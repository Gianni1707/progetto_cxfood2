"use strict";

// Livello "scraping": identico nello spirito al bot Telegram.
// Lancia gallery-dl come sottoprocesso, capisce quali file sono nuovi
// confrontando lo snapshot della cartella prima/dopo, e gestisce la pulizia.

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const {
  DOWNLOAD_DIR,
  COOKIES_FILE,
  ARCHIVE_FILE,
  GALLERYDL_CONFIG,
  USERNAME,
  ETA_MAX_ORE,
  MEDIA_EXT,
} = require("./config");
const { log } = require("./logger");

// Generatore: tutti i file (ricorsivo) sotto una cartella.
function* walkFiles(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walkFiles(full);
    else if (entry.isFile()) yield full;
  }
}

function snapshotFiles(dir) {
  return new Set(walkFiles(dir));
}

function isMedia(filepath) {
  return MEDIA_EXT.has(path.extname(filepath).toLowerCase());
}

// Esegue gallery-dl e restituisce la lista dei file media NUOVI.
function scaricaStorie() {
  return new Promise((resolve) => {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
    const prima = snapshotFiles(DOWNLOAD_DIR);

    const args = [
      "-d",
      DOWNLOAD_DIR,
      "--cookies",
      COOKIES_FILE,
      "--download-archive",
      ARCHIVE_FILE,
      "--sleep-request",
      "3",
    ];
    // Usa la config con il post-processor "mtime" solo se il file esiste,
    // cosi' un'eventuale assenza non blocca i download.
    if (fs.existsSync(GALLERYDL_CONFIG)) {
      args.push("--config", GALLERYDL_CONFIG);
    }
    args.push(`https://www.instagram.com/stories/${USERNAME}/`);

    const proc = spawn("gallery-dl", args);

    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (d) => (stdout += d.toString()));
    proc.stderr.on("data", (d) => (stderr += d.toString()));

    // Timeout di 5 minuti, come nel bot Telegram.
    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      log("gallery-dl timeout (5 min).");
      resolve([]);
    }, 300000);

    proc.on("error", (e) => {
      clearTimeout(timer);
      if (e.code === "ENOENT") log("gallery-dl non trovato nel PATH.");
      else log("gallery-dl errore di avvio: " + e);
      resolve([]);
    });

    proc.on("close", () => {
      clearTimeout(timer);
      if (stdout.trim()) log("gallery-dl: " + stdout.trim());
      if (stderr.trim()) log("gallery-dl (err): " + stderr.trim());

      const dopo = snapshotFiles(DOWNLOAD_DIR);
      // Ordina per data reale della storia (mtime impostato dal post-processor),
      // cosi' vengono pubblicate nell'ordine di pubblicazione originale.
      const nuovi = [...dopo]
        .filter((f) => !prima.has(f) && isMedia(f))
        .map((f) => {
          let mt = 0;
          try {
            mt = fs.statSync(f).mtimeMs;
          } catch {
            /* file sparito: resta in coda */
          }
          return [mt, f];
        })
        .sort((a, b) => a[0] - b[0])
        .map(([, f]) => f);
      resolve(nuovi);
    });
  });
}

// Cancella i file media piu' vecchi di ETA_MAX_ORE e rimuove le cartelle vuote.
function pulizia() {
  if (!fs.existsSync(DOWNLOAD_DIR)) return;
  const soglia = Date.now() - ETA_MAX_ORE * 3600 * 1000;

  let eliminati = 0;
  let errori = 0;
  let byteLiberati = 0;

  for (const f of walkFiles(DOWNLOAD_DIR)) {
    if (!isMedia(f)) continue;
    try {
      const st = fs.statSync(f);
      if (st.mtimeMs < soglia) {
        byteLiberati += st.size;
        fs.unlinkSync(f);
        eliminati++;
      }
    } catch (e) {
      errori++;
      log(`Errore eliminazione ${f}: ${e}`);
    }
  }

  // Rimuovi le cartelle vuote, dalle piu' profonde alle meno profonde.
  let cartelleRimosse = 0;
  const dirs = [];
  const collect = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const full = path.join(d, entry.name);
        collect(full);
        dirs.push(full);
      }
    }
  };
  try {
    collect(DOWNLOAD_DIR);
  } catch {
    /* niente */
  }
  dirs.sort(
    (a, b) => b.split(path.sep).length - a.split(path.sep).length
  );
  for (const d of dirs) {
    try {
      fs.rmdirSync(d); // fallisce se non vuota, ed e' ok
      cartelleRimosse++;
    } catch {
      /* cartella non vuota: ok */
    }
  }

  const mb = byteLiberati / (1024 * 1024);
  log(
    `Pulizia: eliminati ${eliminati} file (${mb.toFixed(1)} MB), ` +
      `${cartelleRimosse} cartelle vuote rimosse, errori: ${errori}`
  );
}

module.exports = { scaricaStorie, pulizia };

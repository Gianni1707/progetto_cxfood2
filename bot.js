"use strict";

/**
 * Bot WhatsApp per le storie di una mensa Instagram, versione "gruppo unico".
 *
 * Funziona cosi':
 * - Gira sempre, in background, sul PC, collegato a un numero WhatsApp
 *   (sessione tramite QR code, salvata in auth_info/).
 * - Ogni INTERVALLO_MIN minuti (solo nelle finestre orarie configurate) controlla
 *   le storie nuove e le PUBBLICA in un unico gruppo WhatsApp (TARGET_GROUP_JID).
 * - Ogni notte all'ora configurata cancella i file media piu' vecchi di
 *   ETA_MAX_ORE ore, mantenendo l'archivio per evitare ri-download.
 *
 * Setup del gruppo: avvia il bot, scrivi "/id" nel gruppo desiderato; il bot
 * risponde con il JID da incollare in .env come TARGET_GROUP_JID.
 *
 * Requisiti:
 *   npm install
 *   gallery-dl installato e nel PATH
 */

const fs = require("fs");
const path = require("path");
const cron = require("node-cron");
const qrcode = require("qrcode-terminal");
const P = require("pino");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} = require("@whiskeysockets/baileys");

const config = require("./config");
const { log } = require("./logger");
const { scaricaStorie, pulizia } = require("./instagram");

const {
  USERNAME,
  AUTH_DIR,
  TARGET_GROUP_JID,
  INTERVALLO_MIN,
  FINESTRE,
  ORA_PULIZIA,
  PAUSA_INVIO_MS,
} = config;

const FOTO_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const VIDEO_EXT = new Set([".mp4", ".mov"]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Finestre orarie ----------
function inFinestra() {
  if (!FINESTRE || FINESTRE.length === 0) return true;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  return FINESTRE.some(([a, b]) => {
    const [ah, am] = a.split(":").map(Number);
    const [bh, bm] = b.split(":").map(Number);
    return cur >= ah * 60 + am && cur <= bh * 60 + bm;
  });
}

// ---------- Pubblicazione storie ----------
function captionPer(filepath) {
  // Uso l'mtime del file (istante in cui la storia e' stata scaricata): e'
  // una buona approssimazione, dato che il bot controlla spesso, ed e'
  // comunque meglio dell'ora attuale per non dare date fuorvianti.
  try {
    const ts = fs.statSync(filepath).mtime;
    const p2 = (n) => String(n).padStart(2, "0");
    return (
      `Storia @${USERNAME} - ${p2(ts.getHours())}:${p2(ts.getMinutes())} ` +
      `del ${p2(ts.getDate())}/${p2(ts.getMonth() + 1)}`
    );
  } catch {
    return `Storia @${USERNAME}`;
  }
}

// Pubblica un file nel gruppo target. Ritorna true/false.
async function inviaAlGruppo(sock, filepath) {
  const ext = path.extname(filepath).toLowerCase();
  const caption = captionPer(filepath);
  try {
    const media = fs.readFileSync(filepath);
    if (FOTO_EXT.has(ext)) {
      await sock.sendMessage(TARGET_GROUP_JID, { image: media, caption });
    } else if (VIDEO_EXT.has(ext)) {
      await sock.sendMessage(TARGET_GROUP_JID, { video: media, caption });
    } else if (ext === ".gif") {
      await sock.sendMessage(TARGET_GROUP_JID, {
        video: media,
        gifPlayback: true,
        caption,
      });
    } else {
      await sock.sendMessage(TARGET_GROUP_JID, {
        document: media,
        fileName: path.basename(filepath),
        caption,
      });
    }
    return true;
  } catch (e) {
    log(`Errore pubblicazione nel gruppo (${filepath}): ${e}`);
    return false;
  }
}

// ---------- Comandi di setup ----------
// Nota: usando il proprio numero come bot, i messaggi inviati dal telefono
// arrivano con fromMe=true. Gestiamo comunque /id e /status per comodita'.
async function handleCommand(sock, jid, text) {
  const cmd = text.replace(/^\//, "");

  if (cmd === "id") {
    const tipo = jid.endsWith("@g.us") ? "gruppo" : "chat";
    await sock.sendMessage(jid, {
      text:
        `JID di questo ${tipo}:\n${jid}\n\n` +
        "Incollalo in .env come TARGET_GROUP_JID e riavvia il bot.",
    });
  } else if (cmd === "status") {
    await sock.sendMessage(jid, {
      text:
        `Account monitorato: @${USERNAME}\n` +
        `Gruppo configurato: ${TARGET_GROUP_JID || "(nessuno)"}\n` +
        `Controllo ogni ${INTERVALLO_MIN} min nelle finestre orarie.`,
    });
  }
  // Qualsiasi altro testo viene ignorato.
}

// ---------- Job ----------
async function jobCheckStorie(sock) {
  if (!inFinestra()) return;
  log("Controllo storie...");
  const nuovi = await scaricaStorie();
  if (nuovi.length === 0) {
    log("Nessuna nuova storia.");
    return;
  }
  if (!TARGET_GROUP_JID) {
    log(
      `Trovate ${nuovi.length} storie ma nessun gruppo configurato ` +
        "(TARGET_GROUP_JID vuoto). Scrivi /id nel gruppo per ottenerne il JID."
    );
    return;
  }
  log(`Trovate ${nuovi.length} storie. Pubblico nel gruppo.`);
  for (const f of nuovi) {
    await inviaAlGruppo(sock, f);
    await sleep(PAUSA_INVIO_MS);
  }
}

// ---------- Avvio / connessione WhatsApp ----------
async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: P({ level: "silent" }),
    browser: ["BotMensa", "Chrome", "1.0"],
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log(
        "\nScansiona questo QR con WhatsApp del numero del bot:\n" +
          "(Impostazioni > Dispositivi collegati > Collega un dispositivo)\n"
      );
      qrcode.generate(qr, { small: true });
    }

    if (connection === "open") {
      log("Bot connesso a WhatsApp.");
      // Elenca i gruppi per aiutare a individuare il JID da configurare.
      try {
        const groups = await sock.groupFetchAllParticipating();
        const righe = Object.values(groups).map(
          (g) => `  ${g.id}  ->  ${g.subject}`
        );
        log(
          "Gruppi di cui il bot fa parte:\n" +
            (righe.length ? righe.join("\n") : "  (nessuno)")
        );
        if (TARGET_GROUP_JID) {
          const membro = !!groups[TARGET_GROUP_JID];
          log(
            `Gruppo target ${TARGET_GROUP_JID}: ` +
              (membro
                ? "OK, il bot e' membro."
                : "ATTENZIONE: il bot non risulta membro di questo gruppo.")
          );
        } else {
          log(
            "TARGET_GROUP_JID non configurato: scrivi /id nel gruppo desiderato " +
              "per ottenerne il JID, poi mettilo in .env e riavvia."
          );
        }
      } catch (e) {
        log("Impossibile elencare i gruppi: " + e);
      }
    }

    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = code === DisconnectReason.loggedOut;
      log(
        `Connessione chiusa (code=${code}). ` +
          (loggedOut
            ? "Logout: cancella la cartella auth_info e riscansiona il QR."
            : "Riconnessione...")
      );
      if (!loggedOut) start();
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      if (!msg.message) continue;
      const jid = msg.key.remoteJid;
      if (!jid) continue;
      const text = (
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        ""
      )
        .trim()
        .toLowerCase();
      // Reagiamo solo ai comandi noti (anche se inviati dal proprio telefono).
      if (text !== "/id" && text !== "id" && text !== "/status" && text !== "status") {
        continue;
      }
      try {
        await handleCommand(sock, jid, text);
      } catch (e) {
        log(`Errore gestione comando da ${jid}: ${e}`);
      }
    }
  });

  // Job: controllo storie. Primo dopo 10s, poi ogni INTERVALLO_MIN minuti.
  setTimeout(
    () => jobCheckStorie(sock).catch((e) => log("Errore job storie: " + e)),
    10000
  );
  setInterval(
    () => jobCheckStorie(sock).catch((e) => log("Errore job storie: " + e)),
    INTERVALLO_MIN * 60 * 1000
  );

  // Job: pulizia file vecchi una volta al giorno a ORA_PULIZIA.
  const [ph, pm] = ORA_PULIZIA.split(":").map(Number);
  cron.schedule(`${pm} ${ph} * * *`, () => {
    try {
      pulizia();
    } catch (e) {
      log("Errore pulizia: " + e);
    }
  });

  log(
    `Bot avviato. Controllo ogni ${INTERVALLO_MIN} min nelle finestre, ` +
      `pulizia file vecchi ogni giorno alle ${ORA_PULIZIA}.`
  );
}

start().catch((e) => log("Errore avvio: " + e));

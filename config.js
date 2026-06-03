"use strict";

// ============= CONFIGURAZIONE =============
// Carica le variabili da .env se presente (non obbligatorio).
require("dotenv").config();

const path = require("path");

// Cartella di base: la stessa in cui sta questo file.
// Cosi' funziona qualunque sia la working directory da cui si lancia il bot.
const BASE_DIR = __dirname;

const env = process.env;

module.exports = {
  // Account Instagram monitorato
  USERNAME: env.USERNAME || "cx_food",

  // Gruppo WhatsApp di destinazione (JID, es. "120363xxxxxxxxxxxx@g.us").
  // Vuoto = il bot non pubblica nulla: scrivi /id nel gruppo per ottenerne
  // il JID, poi incollalo qui (o in .env).
  TARGET_GROUP_JID: env.TARGET_GROUP_JID || "",

  // Percorsi (sovrascrivibili da .env)
  DOWNLOAD_DIR: env.DOWNLOAD_DIR || path.join(BASE_DIR, "downloads"),
  COOKIES_FILE: env.COOKIES_FILE || path.join(BASE_DIR, "cookies.txt"),
  ARCHIVE_FILE:
    env.ARCHIVE_FILE || path.join(BASE_DIR, "downloads", "storie_archive.txt"),
  LOG_FILE: env.LOG_FILE || path.join(BASE_DIR, "storie_log.txt"),

  // Config di gallery-dl: contiene il post-processor "mtime" che imposta la
  // data del file alla data reale della storia. Se il file non esiste,
  // gallery-dl viene lanciato senza --config (mtime = istante del download).
  GALLERYDL_CONFIG:
    env.GALLERYDL_CONFIG || path.join(BASE_DIR, "gallery-dl.conf"),

  // Sessione WhatsApp (equivalente dei "cookie": va tenuta privata)
  AUTH_DIR: env.AUTH_DIR || path.join(BASE_DIR, "auth_info"),

  // Quanto spesso controllare le storie (in minuti)
  INTERVALLO_MIN: parseInt(env.INTERVALLO_MIN || "30", 10),

  // Finestre orarie in cui controllare ("HH:MM"). Lista vuota = sempre.
  FINESTRE: [
    ["09:00", "13:00"], // pranzo
    ["16:00", "19:30"], // cena
  ],

  // Pulizia automatica: cancella i media piu' vecchi di X ore
  ETA_MAX_ORE: parseInt(env.ETA_MAX_ORE || "24", 10),
  ORA_PULIZIA: env.ORA_PULIZIA || "22:00", // ogni sera

  // Pausa tra l'invio di una storia e la successiva (ms), per un ritmo "umano".
  PAUSA_INVIO_MS: parseInt(env.PAUSA_INVIO_MS || "1500", 10),

  MEDIA_EXT: new Set([
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".mp4",
    ".mov",
    ".gif",
  ]),
};
// ==========================================

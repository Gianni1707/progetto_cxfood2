"use strict";

const fs = require("fs");
const path = require("path");
const { LOG_FILE } = require("./config");

// Log identico nello spirito a quello del bot Telegram: stampa a console
// e accoda su file con timestamp.
function log(msg) {
  // toLocaleString("sv-SE") -> "2026-06-02 12:24:00" (formato ordinabile)
  const ts = new Date().toLocaleString("sv-SE");
  const line = `[${ts}] ${msg}`;
  console.log(line);
  try {
    fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
    fs.appendFileSync(LOG_FILE, line + "\n", "utf-8");
  } catch (e) {
    // se non riusciamo a scrivere il log su file, almeno non crashiamo
    console.error("Impossibile scrivere il log su file:", e);
  }
}

module.exports = { log };

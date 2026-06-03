# bot_mensa (WhatsApp)

Bot WhatsApp che pubblica automaticamente le storie Instagram di `@cx_food` in **un unico gruppo WhatsApp**.
È la versione WhatsApp del [bot Telegram](https://github.com/Gianni1707/progetto_cxfood): stessa logica di scraping, diverso canale di messaggistica.

> ⚠️ Usa la libreria **Baileys**, che pilota WhatsApp Web in modo **non ufficiale**.
> Questo viola i Termini di Servizio di WhatsApp e comporta il **rischio di ban del numero** collegato.
> Tienilo a basso volume e non usarlo per spam.

## Requisiti
- Node.js 18+
- `gallery-dl` installato e disponibile nel PATH
- Un numero WhatsApp collegabile (vedi sotto)

## Installazione
```bash
npm install

# gallery-dl (downloader Instagram), via pip:
pip install gallery-dl
gallery-dl --version   # verifica che sia nel PATH
```

## Configurazione
- (Opzionale) Copia `.env.example` in `.env` per sovrascrivere i default (`USERNAME`, percorsi, intervalli...). Senza `.env` valgono i default in `config.js`.
- Procurati `cookies.txt` di una sessione Instagram autenticata (le storie non sono visibili senza login). Vedi la sezione **Cookie Instagram**.

## Avvio
```bash
npm start
```
Al **primo avvio** appare un **QR code** nel terminale: aprilo con WhatsApp del numero del bot
(`Impostazioni > Dispositivi collegati > Collega un dispositivo`) e scansionalo.
La sessione viene salvata in `auth_info/`: dai riavvii successivi non serve più il QR.

## Collegare il gruppo
Il bot pubblica in **un solo gruppo**, indicato da `TARGET_GROUP_JID`. Per ottenerne il JID:
1. Assicurati che il numero del bot sia **membro del gruppo**.
2. Avvia il bot (`npm start`). All'avvio elenca nel log tutti i gruppi di cui fa parte, con il relativo JID.
3. In alternativa, scrivi **`/id`** nel gruppo: il bot risponde con il JID.
4. Incolla quel JID in `.env` come `TARGET_GROUP_JID=...@g.us` e riavvia.

Comandi di servizio (funzionano anche senza `/`):
- `/id` → mostra il JID della chat/gruppo in cui lo scrivi.
- `/status` → mostra account monitorato, gruppo configurato e intervallo.

## Come funziona
1. **`gallery-dl`** viene lanciato come sottoprocesso ogni `INTERVALLO_MIN` minuti, ma **solo nelle finestre orarie** configurate (default: 9-13 e 16-19:30):
   ```bash
   gallery-dl -d ./downloads --cookies ./cookies.txt \
     --download-archive ./downloads/storie_archive.txt \
     --sleep-request 3 --config ./gallery-dl.conf \
     https://www.instagram.com/stories/cx_food/
   ```
   - `--download-archive` annota gli ID già scaricati → niente doppioni.
   - `--sleep-request 3` evita il rate-limit di Instagram.
   - `--config ./gallery-dl.conf` attiva il post-processor **`mtime`**, che imposta la data del file (`mtime`) alla **data reale della storia** invece che all'istante del download. Così l'ordine cronologico, la soglia delle 24h e le caption (es. *"Storia @cx_food - 12:30 del 02/06"*) usano la data effettiva di pubblicazione.
2. Il bot capisce quali file sono **nuovi** confrontando lo snapshot della cartella prima/dopo l'esecuzione, e li pubblica nel gruppo `TARGET_GROUP_JID` (con una piccola pausa tra una storia e l'altra).
3. **Pulizia notturna** (default 22:00): cancella i media più vecchi di `ETA_MAX_ORE` ore, tenendo l'archivio anti-duplicati.

## Cookie Instagram (`cookies.txt`)
Identico al bot Telegram. In breve:
1. **Crea un account Instagram dedicato** al bot (non usare il personale).
2. **Login da browser** su `https://www.instagram.com` con quell'account; verifica di vedere le storie di `@cx_food`.
3. Installa un'estensione che esporta i cookie in **formato Netscape** ("Get cookies.txt LOCALLY" su Chrome, "cookies.txt" su Firefox).
4. Esporta i cookie del dominio `instagram.com` e salvali come `cookies.txt` (percorso `COOKIES_FILE`).
5. Test manuale: `gallery-dl --cookies ./cookies.txt https://www.instagram.com/stories/cx_food/`.

I cookie **scadono** (settimane, o subito se Instagram rileva un IP nuovo / un logout): quando il bot smette di scaricare, controlla il log per errori `401`/login e rigenerali.

## Il numero WhatsApp
- Il numero collegato al bot riceve l'SMS/chiamata di verifica **una sola volta** (al primo QR). Dopo, il bot vive sulla sessione in `auth_info/`.
- ⚠️ Se usi il **tuo numero personale**, un eventuale ban di WhatsApp colpirebbe il *tuo* account: tieni il volume basso. Per usi più sicuri o duraturi conviene un numero dedicato (SIM prepagata economica o eSIM).

## Struttura del progetto
| File | Ruolo |
|------|-------|
| `bot.js` | Connessione WhatsApp (Baileys), pubblicazione nel gruppo, comandi, job |
| `instagram.js` | `gallery-dl`, rilevamento file nuovi, pulizia |
| `config.js` | Configurazione (con override da `.env`) |
| `logger.js` | Log su console + file |
| `gallery-dl.conf` | Config di gallery-dl: post-processor `mtime` (data reale della storia) |

## Sicurezza
- Non committare mai `auth_info/`, `cookies.txt`, `.env` (già in `.gitignore`): equivalgono a credenziali.
- La cartella `auth_info/` dà accesso completo all'account WhatsApp del bot: trattala come una password.

## Licenza
[MIT](LICENSE).

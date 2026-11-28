# Personal Hub

Applicazione desktop Windows per gestire attività, progetti, agenda, note e promemoria.
Tauri 2 + React + TypeScript + Tailwind. I dati sono file JSON in una cartella locale
(eventualmente dentro OneDrive, sincronizzata dal client ufficiale). Nessun server, nessun account,
funziona offline.

## Requisiti per compilare (una volta sola)

1. **Node.js 20+** – https://nodejs.org
2. **Rust** – https://rustup.rs (toolchain `stable-x86_64-pc-windows-msvc`)
3. **Microsoft C++ Build Tools** – «Sviluppo di applicazioni desktop con C++» da
   https://visualstudio.microsoft.com/visual-cpp-build-tools/
4. **WebView2** – già presente su Windows 10/11 aggiornati.

## Comandi

```powershell
npm install            # dipendenze
npm run tauri dev      # avvio in sviluppo con ricaricamento automatico
npm test               # test del dominio (parser, ricorrenze, focus, notifiche, statistiche)
cargo test --manifest-path src-tauri/Cargo.toml   # test del core Rust (file, conflitti, backup)
npm run tauri build    # installer
```

L'installer viene creato in:

- `src-tauri/target/release/bundle/nsis/Personal Hub_1.0.0_x64-setup.exe` (consigliato, installazione per utente senza diritti di amministratore)
- `src-tauri/target/release/bundle/msi/Personal Hub_1.0.0_x64_it-IT.msi`

In alternativa, pubblicando il progetto su GitHub, il workflow `.github/workflows/build-windows.yml`
compila e allega l'installer a ogni tag `v*` (o da «Run workflow»).

`npm run dev` apre un'anteprima nel browser con dati salvati nel browser stesso: serve solo per lo
sviluppo dell'interfaccia, ed è segnalata da un banner.

## Uso quotidiano

| Azione | Come |
| --- | --- |
| Cattura rapida da qualsiasi programma | `Ctrl+Alt+Spazio` (modificabile in Impostazioni) |
| Aggiunta rapida nell'app | `Ctrl+N` |
| Ricerca e comandi | `Ctrl+K` |
| Widget sempre in primo piano | clic sull'icona nella tray |
| Blocco appunti sempre aperto | tray → «Mostra/nascondi blocco appunti», pulsante «Appunti» in basso nella barra laterale o icona nel widget |
| Chiudere del tutto l'app | menu della tray → Esci (chiudere la finestra la nasconde soltanto) |

Il campo di cattura capisce l'italiano: `Ricordami venerdì alle 10 di inviare la documentazione a Pietro per il progetto OOBM`,
`Report ogni lunedì alle 9`, `Pagare F24 entro il 16 !urgente`, `Revisione regole @Marco ~1h30 #firewall`.
Con una data diventa un'attività, altrimenti va nell'Inbox. `Ctrl+Invio` forza attività, `Maiusc+Invio` forza Inbox.

## Blocco appunti

Finestrella piccola, sempre in primo piano (disattivabile con la puntina), da tenere aperta in un angolo dello schermo.
Ricorda posizione e dimensioni e, se era aperta, si riapre da sola all'avvio di Windows.

- **Appunti** (`Ctrl+1`): pagina libera con lo stesso editor delle note (checklist con `[]`, titoli, tabelle, immagini
  incollate). È una pagina vera, «Blocco appunti», che trovi anche in Note e nella ricerca. «Archivia» sposta il contenuto
  in una pagina «Appunti del <data>» e svuota il blocco.
- **Da fare** (`Ctrl+2`): scrivi e premi Invio. Il testo è interpretato come nella cattura rapida («domani alle 10», `!alta`,
  `#progetto`) e diventa un'attività vera, visibile anche in Oggi e nelle liste. Le completate restano visibili barrate
  fino a fine giornata.

## Note e documentazione (stile Notion)

- Pagine annidate senza limiti, raggruppate per progetto, con icona, tag e tipo (nota, riunione, riferimento).
- Editor a blocchi: premi `/` per titoli, elenchi, checklist, toggle, citazioni/callout, codice, tabelle, divisori e immagini.
- Immagini e screenshot: incollali (`Ctrl+V`), trascinali nella pagina o usa `/immagine`; si ridimensionano trascinando i bordi.
  Vengono salvati come file in `attachments/<id-pagina>/` e la pagina li riferisce con un percorso relativo.
- Le voci di checklist non spuntate diventano attività con un clic («Crea N attività»); la spunta nella pagina e lo stato
  dell'attività restano allineati.
- Ogni progetto ha la sua scheda «Note e documentazione» con le proprie pagine.
- Esportazione di una pagina in Markdown dal menu «…».

## Diagrammi (stile Visio)

Tre editor a scelta, per ogni singolo diagramma (menu «Nuovo diagramma», raggruppato per editor):

| Editor | Quando usarlo | Formato nativo |
|---|---|---|
| **Moderno** (su misura, React Flow) | schemi di rete e flussi puliti, veloci da fare | `.json` Personal Hub |
| **Excalidraw** (MIT) | schizzi a mano libera, lavagna, idee | `.excalidraw` |
| **draw.io** (Apache 2.0) | schemi tecnici completi, stencil Cisco/rack/cloud, Visio | `.drawio` |

- **Moderno**: tavolozza con dispositivi (firewall, VPN, IPS, router, switch, core L3, AP, server, VM, DB, cloud, PC…),
  forme da flusso, zone colorate (DMZ, LAN, management) che trascinano con sé i nodi contenuti, note, collegamenti
  con etichetta/colore/tratteggio/frecce, pannello proprietà, annulla/ripeti, copia/incolla/duplica, allineamento,
  griglia magnetica, minimappa. Le esportazioni PNG/SVG sono generate in vettoriale dai dati (identiche su ogni sistema).
- **Excalidraw**: caricato solo quando serve, font inclusi localmente, IA disattivata; libreria di rete inclusa
  (76 elementi da 6 librerie MIT, vedi `src/components/diagram/libraries/ATTRIBUTION.md`).
- **draw.io**: integrato **completamente offline**; forme generali, flusso, rete, Cisco, Cisco SAFE e rack aperte
  di default, altre da «Altre forme». Il PNG esportato contiene il diagramma ed è riapribile in draw.io.
- Per tutti: salvataggio automatico, anteprima in galleria, ricerca nelle etichette, **Esporta e condividi**
  (PNG, SVG, formato nativo, stampa/«Salva come PDF», copia negli appunti per Teams/Outlook, inserimento in una
  pagina delle note), importazione di `.drawio`/`.xml`/`.excalidraw`/`.json`. Per i `.vsdx` di Visio: diagramma draw.io
  vuoto e poi File › Importa da › Dispositivo. Ogni progetto ha la scheda «Diagrammi».

draw.io e i font di Excalidraw non sono nel repository: `scripts/fetch-drawio.mjs` (versione fissata, hash SHA-256
verificato) e `scripts/prepare-excalidraw.mjs` li preparano in `public/` alla prima `npm run dev`/`npm run build`.

## Struttura della cartella dati

```
PersonalHub/
  hub.json                versione del formato
  tasks/<id>.json         attività (checklist, promemoria, allegati inclusi)
  projects/<id>.json      progetti con milestone
  events/<id>.json        appuntamenti
  notes/<id>.json         pagine (contenuto a blocchi in JSON + testo semplice per la ricerca)
  inbox/<id>.json         elementi da smistare
  diagrams/<id>.json      diagrammi (editor moderno, Excalidraw o draw.io) con anteprima in attachments/<id>/preview.svg
  attachments/<id>/       file allegati e immagini delle pagine
  settings/settings.json  impostazioni
  trash/                  cestino (30 giorni)
  conflicts/              versioni perse in caso di modifica concorrente
  backups/                backup zip automatici (ultimi 30)
  .lock                   PC che ha la cartella aperta
```

Ogni file è JSON leggibile e modificabile a mano; l'app lo ricarica quando la finestra torna in primo piano.

Sicurezza dei dati: scrittura atomica (file temporaneo + rinomina, con tentativi se OneDrive blocca il file),
controllo di revisione prima di ogni salvataggio, lock tra PC, rilevamento delle copie di conflitto di OneDrive,
controllo dei file «solo online» con pulsante «Mantieni sempre su questo dispositivo», backup zip giornalieri e ripristino.

## Struttura del codice

```
src-tauri/src/storage.rs   file JSON, scrittura atomica, revisioni, cestino, lock, stato OneDrive
src-tauri/src/backup.rs    backup zip e ripristino
src-tauri/src/lib.rs       comandi, finestre, tray, scorciatoia globale, timer notifiche
src/core/                  dominio puro: modello, date, ricorrenze, parser, focus, notifiche, statistiche, ricerca
src/store/                 stato (Zustand) e azioni
src/lib/backend.ts         ponte verso il core Rust
src/components/            componenti condivisi (editor, cattura rapida, palette comandi…)
src/components/diagram/    i tre editor di diagrammi: DrawioCanvas, ExcalidrawCanvas, hub/ (editor moderno)
src/pages/                 schermate
src/windows/               widget, cattura rapida e blocco appunti
```

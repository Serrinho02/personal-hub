# Personal Hub

Applicazione desktop Windows con tre cose sole: **Attività** (cosa devo fare), **Appunti** (al posto di
Blocco note e Word) e **Diagrammi** (schemi di rete e flussi). I progetti raggruppano le tre cose.
Tauri 2 + React + TypeScript + Tailwind. I dati sono file in una cartella locale (eventualmente dentro
OneDrive, sincronizzata dal client ufficiale), **cifrati con una password**. Nessun server, nessun account,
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

L'installer viene creato in `src-tauri/target/release/bundle/nsis/` (`…_x64-setup.exe`, consigliato:
installazione per utente senza diritti di amministratore) e `src-tauri/target/release/bundle/msi/`.

## Build automatica e aggiornamenti (GitHub)

Il workflow `.github/workflows/build-windows.yml` parte a ogni caricamento su `main`:

- se la **versione in `package.json` è nuova** (non esiste ancora il tag `vX.Y.Z`), compila, firma e
  pubblica una **Release** con l'installer e `latest.json`: le app installate trovano l'aggiornamento da sole
  (riquadro in basso a destra, oppure Impostazioni › Aggiornamenti › Controlla ora);
- se la versione è la stessa, compila soltanto: l'installer si scarica da Actions › artefatto «personal-hub-windows».

Configurazione una tantum, in GitHub › Settings › Secrets and variables › Actions › New repository secret:

| Secret | Valore |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | il contenuto del file `personal-hub-updater.key` (chiave privata, da non caricare nel repository) |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | la password della chiave |

La chiave pubblica corrispondente è già in `src-tauri/tauri.conf.json`: l'app installa solo
aggiornamenti firmati con quella chiave. Per scaricare gli aggiornamenti senza login, le Release devono
essere pubbliche (repository pubblico). Se perdi la chiave privata, genera una nuova coppia con
`npx tauri signer generate`, sostituisci `pubkey` nella configurazione e reinstalla l'app a mano una volta.

`npm run dev` apre un'anteprima nel browser con dati salvati nel browser stesso: serve solo per lo
sviluppo dell'interfaccia, ed è segnalata da un banner.

## Uso quotidiano

| Azione | Come |
| --- | --- |
| Cattura rapida da qualsiasi programma | `Ctrl+Alt+Spazio` (modificabile): attività oppure appunto (`Tab` per cambiare) |
| Nuova attività | scrivi nel campo in cima ad «Attività» (tasto `N` per tornarci) oppure `Ctrl+N` |
| Completare / aprire / eliminare | clic sul cerchio · clic sulla riga · icona cestino (o `Spazio` / `Invio` / `Canc` sulla riga) |
| Ricerca e comandi | `Ctrl+K` |
| Widget sempre in primo piano | clic sull'icona nella tray |
| Blocco appunti sempre aperto | tray → «Mostra/nascondi blocco appunti», pulsante «Appunti» in basso nella barra laterale o icona nel widget |
| Chiudere del tutto l'app | menu della tray → Esci (chiudere la finestra la nasconde soltanto) |

Il campo capisce l'italiano: `Ricordami venerdì alle 10 di inviare la documentazione a Pietro #OBM`,
`Report ogni lunedì alle 9`, `Pagare F24 entro il 16 !urgente`. Le attività sono raggruppate in
In ritardo · Oggi · Domani · Prossimi 7 giorni · Più avanti · Senza scadenza, con filtri per progetto.

## Cifratura

- Tutto ciò che sta nella cartella (attività, appunti, diagrammi, immagini, impostazioni, cestino, backup) è cifrato
  con **AES-256-GCM**. La chiave dati è casuale; in `hub.json` c'è solo «avvolta» con una chiave derivata dalla password
  (**Argon2id**, 64 MB, 3 passaggi) e, separatamente, con il **codice di recupero** mostrato una volta all'attivazione.
- Si attiva da Impostazioni › Sicurezza (o dall'invito in «Attività»); i file esistenti e i vecchi backup vengono convertiti.
- **Ricorda su questo PC**: la chiave dati va nel Gestore credenziali di Windows (protetto da DPAPI, legato al tuo utente),
  mai nella cartella dati. Così l'app, il widget e l'avvio automatico non chiedono la password su quel PC; sugli altri sì.
- «Blocca ora» (barra laterale o Impostazioni) toglie la chiave dalla memoria.
- Cambiare password non riscrive i file; un ripristino da backup non può riportare i dati in chiaro.
- Le immagini vengono decifrate al volo dal core (protocollo interno `hubfile://`): non esistono copie in chiaro su disco.
  Unica eccezione: aprire un allegato con il programma predefinito ne scrive una copia nella cartella temporanea di Windows.
- Senza password e senza codice di recupero i dati non sono recuperabili.

## Blocco appunti

Finestrella piccola, sempre in primo piano (disattivabile con la puntina), da tenere aperta in un angolo dello schermo.
Ricorda posizione e dimensioni e, se era aperta, si riapre da sola all'avvio di Windows.

- **Appunti** (`Ctrl+1`): pagina libera con lo stesso editor delle note (checklist con `[]`, titoli, tabelle, immagini
  incollate). È una pagina vera, «Blocco appunti», che trovi anche in Appunti e nella ricerca. «Archivia» sposta il contenuto
  in una pagina «Appunti del <data>» e svuota il blocco.
- **Da fare** (`Ctrl+2`): scrivi e premi Invio. Il testo è interpretato come nella cattura rapida («domani alle 10», `!alta`,
  `#progetto`) e diventa un'attività vera, visibile anche in «Attività». Le completate restano visibili barrate
  fino a fine giornata.

## Appunti (stile Notion)

- Pagine annidate senza limiti, raggruppate per progetto, con icona, tag e tipo (nota, riunione, riferimento).
- Editor a blocchi: premi `/` per titoli, elenchi, checklist, toggle, citazioni/callout, codice, tabelle, divisori e immagini.
- Immagini e screenshot: incollali (`Ctrl+V`), trascinali nella pagina o usa `/immagine`; si ridimensionano trascinando i bordi.
  Vengono salvati come file in `attachments/<id-pagina>/` e la pagina li riferisce con un percorso relativo.
- Le voci di checklist non spuntate diventano attività con un clic («Crea N attività»); la spunta nella pagina e lo stato
  dell'attività restano allineati.
- Ogni progetto ha la sua scheda «Appunti» con le proprie pagine.
- Aprendo «Appunti» compare subito l'ultima pagina modificata; «Nuovo appunto» ne crea una vuota.
- Esportazione di una pagina in Markdown dal menu «…».

## Diagrammi (stile Visio)

Tre editor a scelta, per ogni singolo diagramma (menu «Nuovo diagramma», raggruppato per editor):

| Editor | Quando usarlo | Formato nativo |
|---|---|---|
| **Moderno** (su misura, React Flow) | schemi di rete e flussi puliti, veloci da fare | `.json` Personal Hub |
| **Excalidraw** (MIT) | schizzi a mano libera, lavagna, idee | `.excalidraw` |
| **draw.io** (Apache 2.0) | schemi tecnici completi, stencil Cisco/rack/cloud, Visio | `.drawio` |

- **Moderno**: tavolozza a schede *Generici · Fortinet · Cisco · Aruba · Juniper · I miei · Forme*, con ricerca su
  tutte (es. «nac» trova FortiNAC, ISE e ClearPass). Oltre 120 apparati: linee FortiGate/FortiSwitch/FortiAP/FortiManager/
  FortiAnalyzer/FortiNAC/FortiAuthenticator/FortiSIEM…, Cisco Secure Firewall/ASA/ISE/Catalyst/Nexus/Meraki/Umbrella/Duo…,
  HPE Aruba ClearPass/CX/EdgeConnect/Central…, HPE Juniper SRX/EX/QFX/MX/Mist, più NAC, RADIUS, MFA, PAM, WAF, proxy,
  sandbox, EDR, DDI, SD-WAN e altri generici. Colori dei vendor; le icone sono simboli generici per funzione, non i
  loghi dei produttori.
  **I miei dispositivi**: crea apparati con nome, produttore, colore e icona (una della raccolta oppure un'immagine
  SVG/PNG importata). «Importa più icone…» crea un dispositivo per file: è il modo per usare le icone ufficiali che
  Cisco, Fortinet e HPE pubblicano per gli schemi di rete. Tasto destro su un dispositivo per modificarlo.
  Si aggiunge con un clic (al centro della vista) o trascinando. Zone colorate che trascinano con sé i nodi contenuti,
  note, collegamenti con etichetta/colore/tratteggio/frecce, pannello proprietà, annulla/ripeti, copia/incolla/duplica,
  allineamento, griglia magnetica, minimappa. Le **etichette dei collegamenti stanno sempre sopra** cavi e dispositivi.
  Le esportazioni PNG/SVG sono generate in vettoriale dai dati (identiche su ogni sistema).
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
  hub.json                versione del formato e intestazione di cifratura (chiave avvolta, mai in chiaro)
  tasks/<id>.json         attività (checklist e promemoria inclusi)
  projects/<id>.json      progetti
  notes/<id>.json         appunti (contenuto a blocchi + testo semplice per la ricerca)
  diagrams/<id>.json      diagrammi (editor moderno, Excalidraw o draw.io) con anteprima in attachments/<id>/preview.svg
  attachments/<id>/       file allegati e immagini delle pagine
  settings/settings.json  impostazioni
  trash/                  cestino (30 giorni)
  conflicts/              versioni perse in caso di modifica concorrente
  backups/                backup zip automatici (ultimi 30)
  .lock                   PC che ha la cartella aperta
```

Con la cifratura attiva ogni file inizia con `PHE1` ed è illeggibile senza la chiave; senza cifratura è JSON
leggibile. Le cartelle `events/` e `inbox/` delle versioni precedenti restano per compatibilità (gli elementi
dell'Inbox diventano attività al primo avvio).

Sicurezza dei dati: scrittura atomica (file temporaneo + rinomina, con tentativi se OneDrive blocca il file),
controllo di revisione prima di ogni salvataggio, lock tra PC, rilevamento delle copie di conflitto di OneDrive,
controllo dei file «solo online» con pulsante «Mantieni sempre su questo dispositivo», backup zip giornalieri e ripristino.

## Struttura del codice

```
src-tauri/src/vault.rs     cifratura: AES-256-GCM, Argon2id, codice di recupero, Gestore credenziali
src-tauri/src/storage.rs   file, scrittura atomica, revisioni, cestino, lock, stato OneDrive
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

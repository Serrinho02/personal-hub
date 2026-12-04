//! Personal Hub: guscio Tauri. Espone al frontend comandi per file, backup,
//! finestre, tray, notifiche e scorciatoia globale.

mod backup;
mod keepawake;
mod storage;
mod vault;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use storage::{HubError, HubResult};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewWindow, WindowEvent};
use tauri_plugin_autostart::ManagerExt as AutostartExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

const DEFAULT_SHORTCUT: &str = "Ctrl+Alt+Space";

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct ReminderEntry {
    key: String,
    at: u64,
    title: String,
    body: String,
}

struct Hub {
    root: Mutex<Option<PathBuf>>,
    instance: String,
    write_guard: Mutex<()>,
    schedule: Mutex<Vec<ReminderEntry>>,
    fired: Mutex<HashSet<String>>,
    start_minimized: bool,
    start_route: Option<String>,
    shortcut: Mutex<String>,
    notepad: Mutex<NotepadState>,
}

/// Blocco appunti: aperto/chiuso e posizione, ricordati tra un avvio e l'altro.
#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct NotepadState {
    open: bool,
    x: Option<i32>,
    y: Option<i32>,
    width: Option<u32>,
    height: Option<u32>,
    #[serde(skip)]
    dirty: bool,
}

impl Hub {
    fn root(&self) -> HubResult<PathBuf> {
        self.root
            .lock()
            .unwrap()
            .clone()
            .ok_or_else(|| HubError::new("no_root", "Nessuna cartella dati aperta"))
    }
}

// ---------------------------------------------------------------- configurazione

fn config_path(app: &AppHandle) -> HubResult<PathBuf> {
    let dir = app.path().app_config_dir().map_err(|e| HubError::new("io", e.to_string()))?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir.join("config.json"))
}

fn read_config(app: &AppHandle) -> Value {
    config_path(app).ok().and_then(|p| storage::read_json(&p).ok()).unwrap_or_else(|| json!({}))
}

fn write_config(app: &AppHandle, value: &Value) -> HubResult<()> {
    storage::write_json_plain(&config_path(app)?, value)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    data_dir: Option<String>,
    suggested_dir: String,
    one_drive_detected: bool,
    host: String,
    version: String,
}

// ------------------------------------------------------------------ keep awake (nascosto)

#[tauri::command]
fn keepawake_start(config: keepawake::Config) -> Result<keepawake::Status, String> {
    keepawake::start(config)
}
#[tauri::command]
fn keepawake_pause() -> keepawake::Status {
    keepawake::pause()
}
#[tauri::command]
fn keepawake_resume() -> keepawake::Status {
    keepawake::resume()
}
#[tauri::command]
fn keepawake_stop() -> keepawake::Status {
    keepawake::stop()
}
#[tauri::command]
fn keepawake_status() -> keepawake::Status {
    keepawake::status()
}

#[tauri::command]
fn get_app_info(app: AppHandle) -> AppInfo {
    let cfg = read_config(&app);
    let one_drive = ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"]
        .iter()
        .find_map(|k| std::env::var(k).ok().filter(|v| !v.is_empty()));
    let suggested = match &one_drive {
        Some(od) => PathBuf::from(od).join("PersonalHub"),
        None => app
            .path()
            .document_dir()
            .unwrap_or_else(|_| PathBuf::from("."))
            .join("PersonalHub"),
    };
    AppInfo {
        data_dir: cfg.get("dataDir").and_then(|v| v.as_str()).map(String::from),
        suggested_dir: suggested.to_string_lossy().to_string(),
        one_drive_detected: one_drive.is_some(),
        host: storage::hostname(),
        version: app.package_info().version.to_string(),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenResult {
    opened: bool,
    locked_by: Option<storage::LockInfo>,
    /// cartella cifrata e ancora bloccata: serve la password
    sealed: bool,
}

/// Apre (e se serve crea) la cartella dati. Se un altro PC la sta usando restituisce
/// il lock senza aprirla, a meno di `force`.
#[tauri::command]
fn open_data_dir(app: AppHandle, hub: State<Hub>, path: String, force: bool) -> HubResult<OpenResult> {
    let root = PathBuf::from(path.trim());
    if !root.is_absolute() {
        return Err(HubError::new("invalid", "Serve un percorso assoluto"));
    }
    storage::ensure_structure(&root)?;
    if !force {
        if let Some(lock) = storage::foreign_lock(&root, &hub.instance) {
            return Ok(OpenResult { opened: false, locked_by: Some(lock), sealed: false });
        }
    }
    // Rilascia l'eventuale cartella precedente
    if let Some(prev) = hub.root.lock().unwrap().clone() {
        if prev != root {
            storage::release_lock(&prev, &hub.instance);
        }
    }
    storage::write_lock(&root, &hub.instance)?;
    storage::cleanup_temp(&root);
    *hub.root.lock().unwrap() = Some(root.clone());
    vault::on_open(&root);
    if vault::is_sealed() {
        vault::try_remembered(&root);
    }
    let mut cfg = read_config(&app);
    cfg["dataDir"] = json!(root.to_string_lossy());
    write_config(&app, &cfg)?;
    let _ = app.emit("hub://reloaded", ());
    Ok(OpenResult { opened: true, locked_by: None, sealed: vault::is_sealed() })
}

#[tauri::command]
async fn pick_folder(app: AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .set_title("Scegli la cartella dei dati")
        .blocking_pick_folder()
        .and_then(|p| p.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
}

// ---------------------------------------------------------------- dati

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ChangeEvent {
    collection: String,
    id: String,
    item: Option<Value>,
    origin: String,
}

#[tauri::command]
fn load_all(hub: State<Hub>) -> HubResult<storage::LoadResult> {
    storage::load_all(&hub.root()?)
}

#[tauri::command]
fn write_item(
    app: AppHandle,
    window: WebviewWindow,
    hub: State<Hub>,
    collection: String,
    id: String,
    item: Value,
    expected_rev: Option<u64>,
) -> HubResult<()> {
    let root = hub.root()?;
    {
        let _g = hub.write_guard.lock().unwrap();
        storage::write_item(&root, &collection, &id, &item, expected_rev)?;
    }
    let _ = app.emit(
        "hub://changed",
        ChangeEvent { collection, id, item: Some(item), origin: window.label().to_string() },
    );
    Ok(())
}

#[tauri::command]
fn delete_item(app: AppHandle, window: WebviewWindow, hub: State<Hub>, collection: String, id: String) -> HubResult<()> {
    let root = hub.root()?;
    {
        let _g = hub.write_guard.lock().unwrap();
        storage::trash_item(&root, &collection, &id)?;
    }
    let _ = app.emit("hub://changed", ChangeEvent { collection, id, item: None, origin: window.label().to_string() });
    Ok(())
}

#[tauri::command]
fn restore_item(app: AppHandle, hub: State<Hub>, collection: String, id: String) -> HubResult<Value> {
    let root = hub.root()?;
    let item = {
        let _g = hub.write_guard.lock().unwrap();
        storage::restore_item(&root, &collection, &id)?
    };
    let _ = app.emit(
        "hub://changed",
        ChangeEvent { collection, id, item: Some(item.clone()), origin: "trash".into() },
    );
    Ok(item)
}

#[tauri::command]
fn list_trash(hub: State<Hub>) -> HubResult<Vec<storage::TrashEntry>> {
    storage::list_trash(&hub.root()?)
}

#[tauri::command]
fn purge_trash(hub: State<Hub>, collection: Option<String>, id: Option<String>, older_than_days: Option<u64>) -> HubResult<u32> {
    storage::purge_trash(&hub.root()?, collection.as_deref(), id.as_deref(), older_than_days)
}

#[tauri::command]
fn save_conflict(hub: State<Hub>, collection: String, id: String, item: Value) -> HubResult<String> {
    storage::save_conflict(&hub.root()?, &collection, &id, &item)
}

#[tauri::command]
fn write_settings(app: AppHandle, window: WebviewWindow, hub: State<Hub>, settings: Value) -> HubResult<()> {
    let root = hub.root()?;
    {
        let _g = hub.write_guard.lock().unwrap();
        storage::write_json(&root.join("settings").join("settings.json"), &settings)?;
    }
    let _ = app.emit("hub://settings", json!({ "settings": settings, "origin": window.label() }));
    Ok(())
}

#[tauri::command]
fn storage_status(hub: State<Hub>) -> HubResult<storage::StorageStatus> {
    Ok(storage::storage_status(&hub.root()?))
}

#[tauri::command]
async fn pin_offline(hub: State<'_, Hub>) -> HubResult<()> {
    storage::pin_offline(&hub.root()?)
}

#[tauri::command]
fn open_data_folder(app: AppHandle, hub: State<Hub>, sub: Option<String>) -> HubResult<()> {
    let root = hub.root()?;
    let target = match sub {
        Some(s) => storage::resolve_inside(&root, &s)?,
        None => root,
    };
    app.opener()
        .open_path(target.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| HubError::new("open", e.to_string()))
}

// ---------------------------------------------------------------- allegati

#[tauri::command]
async fn add_attachment(app: AppHandle, hub: State<'_, Hub>, owner_id: String) -> HubResult<Option<Value>> {
    let root = hub.root()?;
    let picked = app.dialog().file().set_title("Scegli il file da allegare").blocking_pick_file();
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else { return Ok(None) };
    storage::copy_attachment(&root, &owner_id, &path).map(Some)
}

#[tauri::command]
fn save_image(hub: State<Hub>, owner_id: String, file_name: String, data_base64: String) -> HubResult<String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|e| HubError::new("invalid", format!("Immagine non valida: {e}")))?;
    storage::save_image(&hub.root()?, &owner_id, &file_name, &bytes)
}

#[tauri::command]
fn save_file(hub: State<Hub>, owner_id: String, file_name: String, data_base64: String) -> HubResult<String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|e| HubError::new("invalid", format!("File non valido: {e}")))?;
    storage::save_file(&hub.root()?, &owner_id, &file_name, &bytes)
}

#[tauri::command]
fn write_preview(hub: State<Hub>, owner_id: String, data_base64: String) -> HubResult<String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|e| HubError::new("invalid", format!("Anteprima non valida: {e}")))?;
    storage::write_preview(&hub.root()?, &owner_id, &bytes)
}

/// Esporta un file binario (PNG, SVG, .drawio) in una posizione scelta dall'utente.
#[tauri::command]
async fn export_binary(app: AppHandle, file_name: String, data_base64: String, ext: String, label: String) -> HubResult<bool> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|e| HubError::new("invalid", e.to_string()))?;
    let ext = ext.trim_start_matches('.').to_string();
    let dest = app
        .dialog()
        .file()
        .set_title("Esporta")
        .set_file_name(&file_name)
        .add_filter(&label, &[ext.as_str()])
        .blocking_save_file();
    match dest.and_then(|p| p.into_path().ok()) {
        Some(d) => {
            std::fs::write(d, bytes)?;
            Ok(true)
        }
        None => Ok(false),
    }
}

/// Esporta un testo (es. una pagina in Markdown) in un file scelto dall'utente.
#[tauri::command]
async fn export_text(app: AppHandle, file_name: String, content: String) -> HubResult<bool> {
    let dest = app
        .dialog()
        .file()
        .set_title("Esporta")
        .set_file_name(&file_name)
        .add_filter("Markdown", &["md"])
        .blocking_save_file();
    match dest.and_then(|p| p.into_path().ok()) {
        Some(d) => {
            std::fs::write(d, content)?;
            Ok(true)
        }
        None => Ok(false),
    }
}

#[tauri::command]
fn open_attachment(app: AppHandle, hub: State<Hub>, path: String) -> HubResult<()> {
    let full = storage::resolve_inside(&hub.root()?, &path)?;
    if !full.exists() {
        return Err(HubError::new("missing", "Il file allegato non esiste più"));
    }
    let raw = std::fs::read(&full)?;
    let target = if vault::is_encrypted_bytes(&raw) {
        // file cifrato: una copia in chiaro nella cartella temporanea locale (mai su OneDrive)
        let dir = std::env::temp_dir().join("PersonalHub");
        std::fs::create_dir_all(&dir)?;
        let name = full.file_name().map(|n| n.to_owned()).unwrap_or_else(|| "allegato".into());
        let out = dir.join(name);
        std::fs::write(&out, vault::open(raw)?)?;
        out
    } else {
        full
    };
    app.opener()
        .open_path(target.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| HubError::new("open", e.to_string()))
}

// ---------------------------------------------------------------- cifratura

#[tauri::command]
fn vault_status(hub: State<Hub>) -> HubResult<Value> {
    Ok(vault::status(&hub.root()?))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EnableResult {
    recovery_code: String,
    converted: u32,
}

/// Attiva la cifratura e converte tutti i file esistenti (backup compresi).
#[tauri::command]
async fn vault_enable(app: AppHandle, password: String, remember: bool) -> HubResult<EnableResult> {
    let hub = app.state::<Hub>();
    let root = hub.root()?;
    let _g = hub.write_guard.lock().unwrap();
    let code = vault::enable(&root, &password)?;
    let converted = storage::encrypt_all(&root)?;
    backup::seal_plain_backups(&root)?;
    if remember {
        // facoltativo: se il Gestore credenziali non risponde la cifratura resta comunque attiva
        let _ = vault::unlock(&root, &password, true);
    }
    let _ = app.emit("hub://vault", ());
    Ok(EnableResult { recovery_code: code, converted })
}

#[tauri::command]
async fn vault_unlock(app: AppHandle, password: String, remember: bool) -> HubResult<()> {
    let root = app.state::<Hub>().root()?;
    vault::unlock(&root, &password, remember)?;
    let _ = app.emit("hub://reloaded", ());
    Ok(())
}

#[tauri::command]
async fn vault_recover(app: AppHandle, code: String, new_password: String) -> HubResult<()> {
    let root = app.state::<Hub>().root()?;
    vault::recover(&root, &code, &new_password)?;
    let _ = app.emit("hub://reloaded", ());
    Ok(())
}

#[tauri::command]
async fn vault_change_password(app: AppHandle, old_password: String, new_password: String) -> HubResult<()> {
    let root = app.state::<Hub>().root()?;
    vault::change_password(&root, &old_password, &new_password)
}

#[tauri::command]
fn vault_new_recovery(hub: State<Hub>) -> HubResult<String> {
    vault::new_recovery(&hub.root()?)
}

#[tauri::command]
fn vault_lock(app: AppHandle, hub: State<Hub>) -> HubResult<()> {
    let _ = hub.root()?;
    vault::lock();
    let _ = app.emit("hub://sealed", ());
    Ok(())
}

/// Smette di ricordare la chiave su questo PC (la password servirà al prossimo avvio).
#[tauri::command]
fn vault_forget_device(hub: State<Hub>) -> HubResult<()> {
    vault::forget(&hub.root()?);
    Ok(())
}

/// Ricorda la chiave su questo PC (richiede la password).
#[tauri::command]
async fn vault_remember(app: AppHandle, password: String) -> HubResult<()> {
    let root = app.state::<Hub>().root()?;
    vault::unlock(&root, &password, true)
}

/// Serve le immagini della cartella allegati, decifrandole al volo (protocollo hubfile://).
/// L'interfaccia legge gli allegati anche con fetch (PDF): il permesso CORS vale solo per l'app stessa.
fn allowed_origin(origin: Option<&str>) -> &'static str {
    match origin {
        Some("http://tauri.localhost") => "http://tauri.localhost",
        Some("https://tauri.localhost") => "https://tauri.localhost",
        Some("tauri://localhost") => "tauri://localhost",
        Some("http://localhost:1420") => "http://localhost:1420",
        _ => "null",
    }
}

fn serve_file(app: &AppHandle, uri_path: &str, origin: Option<&str>) -> tauri::http::Response<Vec<u8>> {
    use tauri::http::{Response, StatusCode};
    let allow = allowed_origin(origin);
    let fail = |code: StatusCode| Response::builder().status(code).header("Access-Control-Allow-Origin", allow).body(Vec::new()).unwrap();
    let rel = percent_decode(uri_path.trim_start_matches('/'));
    if !rel.starts_with("attachments/") {
        return fail(StatusCode::FORBIDDEN);
    }
    let Ok(root) = app.state::<Hub>().root() else { return fail(StatusCode::SERVICE_UNAVAILABLE) };
    let Ok(path) = storage::resolve_inside(&root, &rel) else { return fail(StatusCode::FORBIDDEN) };
    let bytes = match storage::read_bytes(&path) {
        Ok(b) => b,
        Err(e) if e.code == "sealed" => return fail(StatusCode::LOCKED),
        Err(_) => return fail(StatusCode::NOT_FOUND),
    };
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        "pdf" => "application/pdf",
        _ => "application/octet-stream",
    };
    Response::builder()
        .status(StatusCode::OK)
        .header("Content-Type", mime)
        .header("Cache-Control", "no-store")
        .header("Access-Control-Allow-Origin", allow)
        .header("Vary", "Origin")
        .header("X-Content-Type-Options", "nosniff")
        .body(bytes)
        .unwrap()
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[tauri::command]
fn remove_attachment(hub: State<Hub>, path: String) -> HubResult<()> {
    let full = storage::resolve_inside(&hub.root()?, &path)?;
    if !path.starts_with("attachments/") {
        return Err(HubError::new("invalid", "Percorso non valido"));
    }
    if full.exists() {
        std::fs::remove_file(full)?;
    }
    Ok(())
}

#[tauri::command]
fn open_url(app: AppHandle, url: String) -> HubResult<()> {
    let lower = url.to_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://") || lower.starts_with("mailto:")) {
        return Err(HubError::new("invalid", "Sono ammessi solo link http, https e mailto"));
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| HubError::new("open", e.to_string()))
}

/// Apre una sessione SSH in una nuova scheda di Windows Terminal (o in un prompt, se manca).
/// Host e utente sono validati: niente spazi né caratteri che la shell potrebbe interpretare.
#[tauri::command]
fn open_ssh(host: String, port: Option<u16>, user: Option<String>) -> HubResult<()> {
    let ok_host = !host.is_empty() && host.len() <= 255 && host.chars().all(|c| c.is_ascii_alphanumeric() || ".-:_[]%".contains(c));
    if !ok_host || host.starts_with('-') {
        return Err(HubError::new("invalid", "Indirizzo non valido per SSH"));
    }
    let user = user.unwrap_or_default();
    if !user.chars().all(|c| c.is_ascii_alphanumeric() || "._-@\\".contains(c)) || user.starts_with('-') || user.len() > 64 {
        return Err(HubError::new("invalid", "Nome utente non valido per SSH"));
    }
    let target = if user.is_empty() { host.clone() } else { format!("{user}@{host}") };
    let port = port.unwrap_or(22).to_string();
    let title = format!("SSH {host}");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let wt = std::process::Command::new("wt.exe")
            .args(["-w", "0", "new-tab", "--title", &title, "ssh", "-p", &port, &target])
            .spawn();
        if wt.is_ok() {
            return Ok(());
        }
        // senza Windows Terminal: nuova finestra del prompt dei comandi
        const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
        std::process::Command::new("ssh")
            .args(["-p", &port, &target])
            .creation_flags(CREATE_NEW_CONSOLE)
            .spawn()
            .map(|_| ())
            .map_err(|e| HubError::new("ssh", format!("Impossibile avviare ssh: {e}. Installa «Client OpenSSH» dalle funzionalità facoltative di Windows")))
    }
    #[cfg(not(windows))]
    {
        let _ = title;
        std::process::Command::new("x-terminal-emulator")
            .args(["-e", "ssh", "-p", &port, &target])
            .spawn()
            .map(|_| ())
            .map_err(|e| HubError::new("ssh", format!("Impossibile avviare ssh: {e}")))
    }
}

// ---------------------------------------------------------------- backup

#[tauri::command]
async fn backup_now(hub: State<'_, Hub>, label: String) -> HubResult<String> {
    backup::create_backup(&hub.root()?, &label)
}

#[tauri::command]
async fn backup_auto(hub: State<'_, Hub>) -> HubResult<Option<String>> {
    backup::auto_backup(&hub.root()?, 24)
}

#[tauri::command]
fn list_backups(hub: State<Hub>) -> HubResult<Vec<backup::BackupInfo>> {
    backup::list_backups(&hub.root()?)
}

#[tauri::command]
async fn restore_backup(app: AppHandle, hub: State<'_, Hub>, name: String) -> HubResult<String> {
    let root = hub.root()?;
    let safety = {
        let _g = hub.write_guard.lock().unwrap();
        backup::restore_backup(&root, &name)?
    };
    storage::write_lock(&root, &hub.instance)?;
    let _ = app.emit("hub://reloaded", ());
    Ok(safety)
}

#[tauri::command]
async fn export_backup(app: AppHandle, hub: State<'_, Hub>, name: String) -> HubResult<bool> {
    let root = hub.root()?;
    let dest = app
        .dialog()
        .file()
        .set_title("Esporta backup")
        .set_file_name(&name)
        .add_filter("Archivio zip", &["zip"])
        .blocking_save_file();
    match dest.and_then(|p| p.into_path().ok()) {
        Some(d) => backup::export_backup(&root, &name, &d).map(|_| true),
        None => Ok(false),
    }
}

// ---------------------------------------------------------------- notifiche

#[tauri::command]
fn set_schedule(hub: State<Hub>, entries: Vec<ReminderEntry>) {
    *hub.schedule.lock().unwrap() = entries;
}

#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) -> HubResult<()> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| HubError::new("notify", e.to_string()))
}

/// Timer nel processo Rust: funziona anche con tutte le finestre nascoste.
fn start_scheduler(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(15));
        let hub = app.state::<Hub>();
        let now = storage::now_ms();
        let due: Vec<ReminderEntry> = {
            let schedule = hub.schedule.lock().unwrap();
            let fired = hub.fired.lock().unwrap();
            schedule
                .iter()
                .filter(|e| e.at <= now && !fired.contains(&e.key))
                .cloned()
                .collect()
        };
        for e in due {
            hub.fired.lock().unwrap().insert(e.key.clone());
            // Oltre 12 ore di ritardo (PC spento) il frontend gestisce il recupero al riavvio
            if now - e.at < 12 * 3_600_000 {
                let _ = app.notification().builder().title(&e.title).body(&e.body).show();
            }
            let _ = app.emit("hub://reminder-fired", json!({ "key": e.key, "at": e.at }));
        }
    });
}

/// Rinnova il lock ogni 30 secondi e avvisa se un altro PC ha preso la cartella.
fn start_heartbeat(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(30));
        let hub = app.state::<Hub>();
        let Some(root) = hub.root.lock().unwrap().clone() else { continue };
        match storage::read_lock(&root) {
            Some(lock) if lock.instance != hub.instance && lock.host != storage::hostname() => {
                let _ = app.emit("hub://lock-taken", lock);
            }
            _ => {
                let _ = storage::write_lock(&root, &hub.instance);
            }
        }
    });
}

// ---------------------------------------------------------------- finestre e tray

fn place_widget(win: &WebviewWindow) {
    if let (Ok(Some(monitor)), Ok(size)) = (win.current_monitor().or_else(|_| win.primary_monitor()), win.outer_size()) {
        let area = monitor.work_area();
        let margin = (12.0 * monitor.scale_factor()) as i32;
        let x = area.position.x + area.size.width as i32 - size.width as i32 - margin;
        let y = area.position.y + area.size.height as i32 - size.height as i32 - margin;
        let _ = win.set_position(PhysicalPosition::new(x.max(area.position.x), y.max(area.position.y)));
    }
}

/// Primo avvio del blocco appunti: in alto a destra dello schermo.
fn place_notepad(win: &WebviewWindow) {
    if let (Ok(Some(monitor)), Ok(size)) = (win.current_monitor().or_else(|_| win.primary_monitor()), win.outer_size()) {
        let area = monitor.work_area();
        let margin = (16.0 * monitor.scale_factor()) as i32;
        let x = area.position.x + area.size.width as i32 - size.width as i32 - margin;
        let _ = win.set_position(PhysicalPosition::new(x.max(area.position.x), area.position.y + margin));
    }
}

/// La posizione salvata è ancora su uno schermo collegato? (es. monitor esterno scollegato)
fn on_some_monitor(win: &WebviewWindow, x: i32, y: i32) -> bool {
    win.available_monitors().map(|ms| {
        ms.iter().any(|m| {
            let a = m.work_area();
            x + 40 >= a.position.x && x + 40 <= a.position.x + a.size.width as i32 && y >= a.position.y && y + 20 <= a.position.y + a.size.height as i32
        })
    }).unwrap_or(true)
}

fn restore_notepad_geometry(app: &AppHandle, win: &WebviewWindow) {
    let st = app.state::<Hub>().notepad.lock().unwrap().clone();
    if let (Some(w), Some(h)) = (st.width, st.height) {
        let _ = win.set_size(PhysicalSize::new(w.max(200), h.max(160)));
    }
    match (st.x, st.y) {
        (Some(x), Some(y)) if on_some_monitor(win, x, y) => {
            let _ = win.set_position(PhysicalPosition::new(x, y));
        }
        _ => place_notepad(win),
    }
}

fn set_notepad_open(app: &AppHandle, open: bool) {
    let hub = app.state::<Hub>();
    let mut st = hub.notepad.lock().unwrap();
    if st.open != open {
        st.open = open;
        st.dirty = true;
    }
}

fn save_notepad(app: &AppHandle) {
    let hub = app.state::<Hub>();
    let st = {
        let mut st = hub.notepad.lock().unwrap();
        if !st.dirty {
            return;
        }
        st.dirty = false;
        st.clone()
    };
    let mut cfg = read_config(app);
    cfg["notepad"] = json!(st);
    let _ = write_config(app, &cfg);
}

fn show_window(app: &AppHandle, label: &str) {
    if let Some(w) = app.get_webview_window(label) {
        if label == "widget" && !w.is_visible().unwrap_or(false) {
            place_widget(&w);
        }
        if label == "notepad" {
            if !w.is_visible().unwrap_or(false) {
                restore_notepad_geometry(app, &w);
            }
            set_notepad_open(app, true);
        }
        if label == "capture" {
            let _ = w.center();
        }
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        let _ = app.emit_to(label, "hub://shown", ());
    }
}

fn toggle_window(app: &AppHandle, label: &str) {
    if let Some(w) = app.get_webview_window(label) {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
            if label == "notepad" {
                set_notepad_open(app, false);
            }
        } else {
            show_window(app, label);
        }
    }
}

#[tauri::command]
fn window_show(app: AppHandle, label: String, route: Option<String>) {
    show_window(&app, &label);
    if let Some(r) = route {
        let _ = app.emit_to(label.as_str(), "hub://navigate", r);
    }
}

#[tauri::command]
fn window_hide(app: AppHandle, label: String) {
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.hide();
    }
    if label == "notepad" {
        set_notepad_open(&app, false);
    }
}

/// Chiamato dalla finestra principale quando l'interfaccia è pronta.
#[tauri::command]
fn app_ready(app: AppHandle, hub: State<Hub>) {
    if !hub.start_minimized {
        show_window(&app, "main");
    }
    if let Some(route) = &hub.start_route {
        let _ = app.emit_to("main", "hub://navigate", route.clone());
    }
}

#[tauri::command]
fn set_tray_status(app: AppHandle, tooltip: String) {
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_tooltip(Some(tooltip));
    }
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

fn register_shortcut(app: &AppHandle, accel: &str) -> HubResult<()> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    gs.register(accel)
        .map_err(|e| HubError::new("shortcut", format!("Scorciatoia non disponibile ({accel}): {e}")))
}

#[tauri::command]
fn set_shortcut(app: AppHandle, hub: State<Hub>, accel: String) -> HubResult<()> {
    let previous = hub.shortcut.lock().unwrap().clone();
    if let Err(e) = register_shortcut(&app, &accel) {
        let _ = register_shortcut(&app, &previous);
        return Err(e);
    }
    *hub.shortcut.lock().unwrap() = accel;
    Ok(())
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> HubResult<()> {
    let r = if enabled { app.autolaunch().enable() } else { app.autolaunch().disable() };
    r.map_err(|e| HubError::new("autostart", e.to_string()))
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Apri Personal Hub", true, None::<&str>)?;
    let widget = MenuItem::with_id(app, "widget", "Mostra/nascondi widget", true, None::<&str>)?;
    let notepad = MenuItem::with_id(app, "notepad", "Mostra/nascondi blocco appunti", true, None::<&str>)?;
    let capture = MenuItem::with_id(app, "capture", "Cattura rapida", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Esci", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &widget, &notepad, &capture, &sep, &quit])?;
    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("Personal Hub")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_window(app, "main"),
            "widget" => toggle_window(app, "widget"),
            "notepad" => toggle_window(app, "notepad"),
            "capture" => show_window(app, "capture"),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                toggle_window(tray.app_handle(), "widget");
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

fn release_lock_on_exit(app: &AppHandle) {
    let hub = app.state::<Hub>();
    let root = hub.root.lock().unwrap().clone();
    if let Some(root) = root {
        storage::release_lock(&root, &hub.instance);
    }
}

pub fn run() {
    let start_minimized = std::env::args().any(|a| a == "--minimized");
    let start_route = std::env::args().find_map(|a| a.strip_prefix("--open=").map(String::from));
    let instance = format!("{}-{}-{}", storage::hostname(), std::process::id(), storage::now_ms());

    tauri::Builder::default()
        .register_uri_scheme_protocol("hubfile", |ctx, request| {
            let path = request.uri().path().to_string();
            let origin = request.headers().get("Origin").and_then(|v| v.to_str().ok());
            let r = serve_file(ctx.app_handle(), &path, origin);
            let (parts, body) = r.into_parts();
            tauri::http::Response::from_parts(parts, std::borrow::Cow::Owned(body))
        })
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            show_window(app, "main");
            if let Some(route) = argv.iter().find_map(|a| a.strip_prefix("--open=")) {
                let _ = app.emit_to("main", "hub://navigate", route.to_string());
            }
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        show_window(app, "capture");
                    }
                })
                .build(),
        )
        .manage(Hub {
            root: Mutex::new(None),
            instance,
            write_guard: Mutex::new(()),
            schedule: Mutex::new(Vec::new()),
            fired: Mutex::new(HashSet::new()),
            start_minimized,
            start_route,
            shortcut: Mutex::new(DEFAULT_SHORTCUT.to_string()),
            notepad: Mutex::new(NotepadState::default()),
        })
        .setup(|app| {
            let handle = app.handle().clone();
            // icona esplicita su tutte le finestre: la barra delle applicazioni la mostra anche se la cache di Windows è vecchia
            if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../icons/128x128@2x.png")) {
                for w in handle.webview_windows().values() {
                    let _ = w.set_icon(icon.clone());
                }
            }
            build_tray(&handle)?;
            // Blocco appunti: torna dov'era e, se era aperto, si riapre (anche con avvio ridotto a icona)
            if let Some(st) = read_config(&handle).get("notepad").and_then(|v| serde_json::from_value::<NotepadState>(v.clone()).ok()) {
                let open = st.open;
                *handle.state::<Hub>().notepad.lock().unwrap() = st;
                if open {
                    if let Some(w) = handle.get_webview_window("notepad") {
                        restore_notepad_geometry(&handle, &w);
                        let _ = w.show();
                    }
                }
            }
            {
                let h = handle.clone();
                std::thread::spawn(move || loop {
                    std::thread::sleep(Duration::from_secs(2));
                    save_notepad(&h);
                });
            }
            if let Err(e) = register_shortcut(&handle, DEFAULT_SHORTCUT) {
                eprintln!("{}", e.message);
            }
            start_scheduler(handle.clone());
            start_heartbeat(handle.clone());
            Ok(())
        })
        .on_window_event(|window, event| match event {
            // Chiudere una finestra la nasconde: l'app resta nella tray
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = window.hide();
                if window.label() == "notepad" {
                    set_notepad_open(window.app_handle(), false);
                }
            }
            WindowEvent::Moved(pos) if window.label() == "notepad" => {
                if window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false) && pos.x > -10000 {
                    let hub = window.app_handle().state::<Hub>();
                    let mut st = hub.notepad.lock().unwrap();
                    st.x = Some(pos.x);
                    st.y = Some(pos.y);
                    st.dirty = true;
                }
            }
            WindowEvent::Resized(size) if window.label() == "notepad" => {
                if window.is_visible().unwrap_or(false) && size.width > 0 && size.height > 0 && !window.is_minimized().unwrap_or(false) {
                    let hub = window.app_handle().state::<Hub>();
                    let mut st = hub.notepad.lock().unwrap();
                    st.width = Some(size.width);
                    st.height = Some(size.height);
                    st.dirty = true;
                }
            }
            WindowEvent::Focused(false) if window.label() == "capture" => {
                let _ = window.hide();
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            open_ssh,
            keepawake_start,
            keepawake_pause,
            keepawake_resume,
            keepawake_stop,
            keepawake_status,
            save_file,
            vault_status,
            vault_enable,
            vault_unlock,
            vault_recover,
            vault_change_password,
            vault_new_recovery,
            vault_lock,
            vault_forget_device,
            vault_remember,
            get_app_info,
            open_data_dir,
            pick_folder,
            load_all,
            write_item,
            delete_item,
            restore_item,
            list_trash,
            purge_trash,
            save_conflict,
            write_settings,
            storage_status,
            pin_offline,
            open_data_folder,
            add_attachment,
            open_attachment,
            remove_attachment,
            save_image,
            write_preview,
            export_binary,
            export_text,
            open_url,
            backup_now,
            backup_auto,
            list_backups,
            restore_backup,
            export_backup,
            set_schedule,
            notify,
            window_show,
            window_hide,
            app_ready,
            set_tray_status,
            quit_app,
            set_shortcut,
            get_autostart,
            set_autostart,
        ])
        .build(tauri::generate_context!())
        .expect("errore durante l'avvio di Personal Hub")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                save_notepad(app);
                release_lock_on_exit(app);
            }
        });
}


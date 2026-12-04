//! Archiviazione su file JSON: un file per elemento, scrittura atomica,
//! controllo di revisione, cestino, lock tra PC.

use serde::Serialize;
use serde_json::{json, Map, Value};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::thread::sleep;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// Collezioni con un file per elemento.
pub const COLLECTIONS: [&str; 8] = ["tasks", "projects", "events", "notes", "inbox", "diagrams", "devices", "subnets"];
/// Tutte le sottocartelle gestite dall'app.
pub const FOLDERS: [&str; 13] = [
    "tasks", "projects", "events", "notes", "inbox", "diagrams", "devices", "subnets", "attachments", "settings", "trash", "conflicts", "backups",
];
pub const FORMAT_VERSION: u64 = 1;
/// Oltre questo intervallo un lock di un altro PC è considerato abbandonato.
pub const LOCK_STALE_MS: u64 = 120_000;

#[derive(Debug, Serialize)]
pub struct HubError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Value>,
}

impl HubError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        HubError { code: code.into(), message: message.into(), data: None }
    }
}

impl From<std::io::Error> for HubError {
    fn from(e: std::io::Error) -> Self {
        HubError::new("io", e.to_string())
    }
}

impl From<serde_json::Error> for HubError {
    fn from(e: serde_json::Error) -> Self {
        HubError::new("json", e.to_string())
    }
}

pub type HubResult<T> = Result<T, HubError>;

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

pub fn hostname() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .ok()
        .or_else(|| fs::read_to_string("/etc/hostname").ok().map(|s| s.trim().to_string()))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "PC".to_string())
}

/// Accetta solo collezioni note.
pub fn check_collection(c: &str) -> HubResult<()> {
    if COLLECTIONS.contains(&c) {
        Ok(())
    } else {
        Err(HubError::new("invalid", format!("Collezione non valida: {c}")))
    }
}

/// Gli id sono alfanumerici (più - e _): nessun percorso può uscire dalla cartella.
pub fn check_id(id: &str) -> HubResult<()> {
    let ok = !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if ok {
        Ok(())
    } else {
        Err(HubError::new("invalid", format!("Id non valido: {id}")))
    }
}

/// Scrittura atomica: file temporaneo nella stessa cartella, flush su disco, rinomina.
/// La rinomina viene ritentata se OneDrive o l'antivirus tengono il file bloccato.
pub fn atomic_write(path: &Path, bytes: &[u8]) -> HubResult<()> {
    let dir = path.parent().ok_or_else(|| HubError::new("io", "Percorso senza cartella"))?;
    fs::create_dir_all(dir)?;
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("file");
    let tmp = dir.join(format!(".{}.tmp-{}-{}", name, std::process::id(), now_ms()));
    {
        let mut f = File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
    }
    let mut last: Option<std::io::Error> = None;
    for attempt in 0..6u32 {
        match fs::rename(&tmp, path) {
            Ok(()) => return Ok(()),
            Err(e) => {
                last = Some(e);
                sleep(Duration::from_millis(40 * (1 << attempt)));
            }
        }
    }
    let _ = fs::remove_file(&tmp);
    Err(last.map(HubError::from).unwrap_or_else(|| HubError::new("io", "Scrittura non riuscita")))
}

/// Scrive un contenuto della cartella dati (cifrato se la cartella è protetta).
pub fn write_json(path: &Path, value: &Value) -> HubResult<()> {
    let mut text = serde_json::to_string_pretty(value)?;
    text.push('\n');
    atomic_write(path, &crate::vault::seal(text.as_bytes())?)
}

/// Scrive in chiaro: solo per file tecnici (hub.json, lock, configurazione locale).
pub fn write_json_plain(path: &Path, value: &Value) -> HubResult<()> {
    let mut text = serde_json::to_string_pretty(value)?;
    text.push('\n');
    atomic_write(path, text.as_bytes())
}

pub fn read_json(path: &Path) -> HubResult<Value> {
    let bytes = crate::vault::open(fs::read(path)?)?;
    let text = String::from_utf8(bytes).map_err(|_| HubError::new("invalid", "Il file non è testo UTF-8"))?;
    // Tollera il BOM UTF-8 dei file modificati con Blocco note
    let text = text.trim_start_matches('\u{feff}');
    Ok(serde_json::from_str(text)?)
}

/// Legge un file della cartella dati come byte, decifrandolo se serve.
pub fn read_bytes(path: &Path) -> HubResult<Vec<u8>> {
    crate::vault::open(fs::read(path)?)
}

/// Cifra i file ancora in chiaro (dopo l'attivazione della cifratura). Restituisce quanti ne ha convertiti.
pub fn encrypt_all(root: &Path) -> HubResult<u32> {
    fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
        if let Ok(entries) = fs::read_dir(dir) {
            for e in entries.flatten() {
                let p = e.path();
                let name = e.file_name().to_string_lossy().to_string();
                if name.starts_with('.') {
                    continue;
                }
                if p.is_dir() {
                    walk(&p, out);
                } else {
                    out.push(p);
                }
            }
        }
    }
    let mut files = Vec::new();
    for c in COLLECTIONS {
        walk(&root.join(c), &mut files);
    }
    for d in ["settings", "trash", "conflicts", "attachments"] {
        walk(&root.join(d), &mut files);
    }
    let mut n = 0;
    for f in files {
        let raw = fs::read(&f)?;
        if crate::vault::is_encrypted_bytes(&raw) {
            continue;
        }
        atomic_write(&f, &crate::vault::seal(&raw)?)?;
        n += 1;
    }
    Ok(n)
}

fn rev_of(v: &Value) -> u64 {
    v.get("rev").and_then(|r| r.as_u64()).unwrap_or(0)
}

/// Crea la struttura della cartella dati se manca.
pub fn ensure_structure(root: &Path) -> HubResult<()> {
    fs::create_dir_all(root)?;
    for f in FOLDERS {
        fs::create_dir_all(root.join(f))?;
    }
    let manifest = root.join("hub.json");
    if !manifest.exists() {
        write_json_plain(
            &manifest,
            &json!({ "app": "PersonalHub", "formatVersion": FORMAT_VERSION, "createdAt": chrono::Local::now().to_rfc3339() }),
        )?;
    }
    // Prova di scrittura
    let probe = root.join(".write-test");
    fs::write(&probe, b"ok").map_err(|e| HubError::new("not_writable", format!("Cartella non scrivibile: {e}")))?;
    let _ = fs::remove_file(probe);
    Ok(())
}

/// Rimuove file temporanei rimasti da scritture interrotte (più vecchi di un'ora).
pub fn cleanup_temp(root: &Path) {
    for c in COLLECTIONS.iter().chain(["settings"].iter()) {
        if let Ok(entries) = fs::read_dir(root.join(c)) {
            for e in entries.flatten() {
                let name = e.file_name().to_string_lossy().to_string();
                if name.starts_with('.') && name.contains(".tmp-") {
                    let old = e
                        .metadata()
                        .and_then(|m| m.modified())
                        .ok()
                        .and_then(|t| t.elapsed().ok())
                        .map(|d| d.as_secs() > 3600)
                        .unwrap_or(false);
                    if old {
                        let _ = fs::remove_file(e.path());
                    }
                }
            }
        }
    }
}

#[derive(Serialize)]
pub struct Issue {
    pub file: String,
    pub kind: String,
    pub message: String,
}

#[derive(Serialize)]
pub struct LoadResult {
    pub collections: Map<String, Value>,
    pub settings: Option<Value>,
    pub issues: Vec<Issue>,
}

fn is_valid_item_file(name: &str) -> Option<String> {
    let stem = name.strip_suffix(".json")?;
    check_id(stem).ok().map(|_| stem.to_string())
}

/// Legge tutte le collezioni in un'unica chiamata.
pub fn load_all(root: &Path) -> HubResult<LoadResult> {
    if crate::vault::is_sealed() {
        return Err(HubError::new("sealed", "I dati sono cifrati: sblocca Personal Hub con la password"));
    }
    let mut collections = Map::new();
    let mut issues = Vec::new();
    for c in COLLECTIONS {
        let mut items = Vec::new();
        let dir = root.join(c);
        if let Ok(entries) = fs::read_dir(&dir) {
            for e in entries.flatten() {
                let name = e.file_name().to_string_lossy().to_string();
                if name.starts_with('.') || !name.ends_with(".json") {
                    continue;
                }
                let rel = format!("{c}/{name}");
                let Some(stem) = is_valid_item_file(&name) else {
                    issues.push(Issue {
                        file: rel,
                        kind: "unexpected".into(),
                        message: "File con nome inatteso (possibile copia di conflitto di OneDrive)".into(),
                    });
                    continue;
                };
                match read_json(&e.path()) {
                    Ok(Value::Object(mut obj)) => {
                        match obj.get("id").and_then(|v| v.as_str()) {
                            Some(inner) if inner != stem => {
                                // Copia creata da OneDrive in caso di conflitto (es. "<id>-NOMEPC.json")
                                issues.push(Issue {
                                    file: rel,
                                    kind: "conflict_copy".into(),
                                    message: format!("Copia in conflitto dell'elemento {inner}"),
                                });
                                continue;
                            }
                            Some(_) => {}
                            None => {
                                obj.insert("id".into(), Value::String(stem.clone()));
                            }
                        }
                        items.push(Value::Object(obj));
                    }
                    Ok(_) => issues.push(Issue { file: rel, kind: "invalid".into(), message: "Il file non contiene un oggetto JSON".into() }),
                    Err(err) => issues.push(Issue { file: rel, kind: "invalid".into(), message: err.message }),
                }
            }
        }
        collections.insert(c.to_string(), Value::Array(items));
    }
    let settings_path = root.join("settings").join("settings.json");
    let settings = if settings_path.exists() {
        match read_json(&settings_path) {
            Ok(v) => Some(v),
            Err(err) => {
                issues.push(Issue { file: "settings/settings.json".into(), kind: "invalid".into(), message: err.message });
                None
            }
        }
    } else {
        None
    };
    Ok(LoadResult { collections, settings, issues })
}

/// Scrive un elemento controllando la revisione su disco.
/// `expected_rev = None` significa elemento nuovo: il file non deve esistere.
pub fn write_item(root: &Path, collection: &str, id: &str, item: &Value, expected_rev: Option<u64>) -> HubResult<()> {
    check_collection(collection)?;
    check_id(id)?;
    let path = root.join(collection).join(format!("{id}.json"));
    if path.exists() {
        let disk = read_json(&path).ok();
        let disk_rev = disk.as_ref().map(rev_of).unwrap_or(0);
        if expected_rev != Some(disk_rev) {
            return Err(HubError {
                code: "conflict".into(),
                message: "L'elemento è stato modificato altrove".into(),
                data: disk,
            });
        }
    } else if let Some(r) = expected_rev {
        if r > 0 {
            // Era stato caricato ma il file non c'è più: eliminato altrove.
            return Err(HubError { code: "gone".into(), message: "L'elemento è stato eliminato altrove".into(), data: None });
        }
    }
    write_json(&path, item)
}

/// Sposta un elemento nel cestino.
pub fn trash_item(root: &Path, collection: &str, id: &str) -> HubResult<Value> {
    check_collection(collection)?;
    check_id(id)?;
    let src = root.join(collection).join(format!("{id}.json"));
    let mut item = read_json(&src)?;
    if let Value::Object(ref mut o) = item {
        o.insert("deletedAt".into(), Value::String(chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string()));
    }
    let dst = root.join("trash").join(collection).join(format!("{id}.json"));
    write_json(&dst, &item)?;
    fs::remove_file(&src)?;
    Ok(item)
}

pub fn restore_item(root: &Path, collection: &str, id: &str) -> HubResult<Value> {
    check_collection(collection)?;
    check_id(id)?;
    let src = root.join("trash").join(collection).join(format!("{id}.json"));
    let mut item = read_json(&src)?;
    if let Value::Object(ref mut o) = item {
        o.remove("deletedAt");
        let rev = o.get("rev").and_then(|r| r.as_u64()).unwrap_or(0) + 1;
        o.insert("rev".into(), json!(rev));
    }
    let dst = root.join(collection).join(format!("{id}.json"));
    if dst.exists() {
        return Err(HubError::new("exists", "Esiste già un elemento con lo stesso id"));
    }
    write_json(&dst, &item)?;
    fs::remove_file(&src)?;
    Ok(item)
}

#[derive(Serialize)]
pub struct TrashEntry {
    pub collection: String,
    pub item: Value,
}

pub fn list_trash(root: &Path) -> HubResult<Vec<TrashEntry>> {
    let mut out = Vec::new();
    for c in COLLECTIONS {
        if let Ok(entries) = fs::read_dir(root.join("trash").join(c)) {
            for e in entries.flatten() {
                if let Ok(item) = read_json(&e.path()) {
                    out.push(TrashEntry { collection: c.to_string(), item });
                }
            }
        }
    }
    Ok(out)
}

/// Elimina definitivamente dal cestino: un elemento preciso o quelli più vecchi di `older_than_days`.
pub fn purge_trash(root: &Path, collection: Option<&str>, id: Option<&str>, older_than_days: Option<u64>) -> HubResult<u32> {
    let mut removed = 0;
    if let (Some(c), Some(i)) = (collection, id) {
        check_collection(c)?;
        check_id(i)?;
        let p = root.join("trash").join(c).join(format!("{i}.json"));
        if p.exists() {
            fs::remove_file(p)?;
            let att = root.join("attachments").join(i);
            if att.is_dir() {
                let _ = fs::remove_dir_all(att);
            }
            removed += 1;
        }
        return Ok(removed);
    }
    let limit = older_than_days.unwrap_or(30);
    for c in COLLECTIONS {
        if let Ok(entries) = fs::read_dir(root.join("trash").join(c)) {
            for e in entries.flatten() {
                let age_days = e
                    .metadata()
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|t| t.elapsed().ok())
                    .map(|d| d.as_secs() / 86_400)
                    .unwrap_or(0);
                if age_days >= limit {
                    if let Some(stem) = e.file_name().to_str().and_then(|n| n.strip_suffix(".json")) {
                        let att = root.join("attachments").join(stem);
                        if att.is_dir() {
                            let _ = fs::remove_dir_all(att);
                        }
                    }
                    if fs::remove_file(e.path()).is_ok() {
                        removed += 1;
                    }
                }
            }
        }
    }
    Ok(removed)
}

/// Salva la versione locale perdente di un conflitto.
pub fn save_conflict(root: &Path, collection: &str, id: &str, item: &Value) -> HubResult<String> {
    check_collection(collection)?;
    check_id(id)?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let rel = format!("conflicts/{collection}/{id}-{stamp}.json");
    write_json(&root.join(&rel), item)?;
    Ok(rel)
}

// ---------------------------------------------------------------- lock

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LockInfo {
    pub host: String,
    pub heartbeat: u64,
    pub instance: String,
}

pub fn read_lock(root: &Path) -> Option<LockInfo> {
    let v = read_json(&root.join(".lock")).ok()?;
    Some(LockInfo {
        host: v.get("host")?.as_str()?.to_string(),
        heartbeat: v.get("heartbeat")?.as_u64()?,
        instance: v.get("instance").and_then(|i| i.as_str()).unwrap_or("").to_string(),
    })
}

/// Restituisce il lock di un altro PC se ancora attivo.
pub fn foreign_lock(root: &Path, instance: &str) -> Option<LockInfo> {
    let lock = read_lock(root)?;
    let fresh = now_ms().saturating_sub(lock.heartbeat) < LOCK_STALE_MS;
    if lock.instance != instance && lock.host != hostname() && fresh {
        Some(lock)
    } else {
        None
    }
}

pub fn write_lock(root: &Path, instance: &str) -> HubResult<()> {
    write_json_plain(
        &root.join(".lock"),
        &json!({ "app": "PersonalHub", "host": hostname(), "pid": std::process::id(), "instance": instance, "heartbeat": now_ms() }),
    )
}

pub fn release_lock(root: &Path, instance: &str) {
    if let Some(lock) = read_lock(root) {
        if lock.instance == instance {
            let _ = fs::remove_file(root.join(".lock"));
        }
    }
}

// ---------------------------------------------------------------- allegati

pub fn copy_attachment(root: &Path, owner_id: &str, source: &Path) -> HubResult<Value> {
    check_id(owner_id)?;
    let name = source
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| HubError::new("invalid", "Nome file non valido"))?;
    let safe: String = name.chars().map(|c| if r#"<>:"/\|?*"#.contains(c) || c.is_control() { '_' } else { c }).collect();
    let dir = root.join("attachments").join(owner_id);
    fs::create_dir_all(&dir)?;
    let mut target = dir.join(&safe);
    let mut n = 1;
    while target.exists() {
        let p = Path::new(&safe);
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
        let ext = p.extension().and_then(|s| s.to_str()).map(|e| format!(".{e}")).unwrap_or_default();
        target = dir.join(format!("{stem} ({n}){ext}"));
        n += 1;
    }
    let bytes = fs::read(source)?;
    let size = bytes.len() as u64;
    atomic_write(&target, &crate::vault::seal(&bytes)?)?;
    let file_name = target.file_name().and_then(|n| n.to_str()).unwrap_or(&safe).to_string();
    Ok(json!({ "name": file_name, "path": format!("attachments/{owner_id}/{file_name}"), "size": size }))
}

/// Salva un'immagine (incollata o trascinata in una nota) nella cartella degli allegati.
pub fn save_image(root: &Path, owner_id: &str, file_name: &str, bytes: &[u8]) -> HubResult<String> {
    check_id(owner_id)?;
    if bytes.len() > 25 * 1024 * 1024 {
        return Err(HubError::new("too_large", "Immagine troppo grande (massimo 25 MB)"));
    }
    let ext = Path::new(file_name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .filter(|e| ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"].contains(&e.as_str()))
        .unwrap_or_else(|| "png".into());
    let stem: String = Path::new(file_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("immagine")
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .take(40)
        .collect();
    let stem = if stem.is_empty() { "immagine".to_string() } else { stem };
    let name = format!("{}-{}.{}", stem, now_ms(), ext);
    let rel = format!("attachments/{owner_id}/{name}");
    atomic_write(&root.join(&rel), &crate::vault::seal(bytes)?)?;
    Ok(rel)
}

/// Salva un file qualsiasi (incollato o trascinato) tra gli allegati di un elemento.
pub fn save_file(root: &Path, owner_id: &str, file_name: &str, bytes: &[u8]) -> HubResult<String> {
    check_id(owner_id)?;
    if bytes.len() > 100 * 1024 * 1024 {
        return Err(HubError::new("too_large", "File troppo grande (massimo 100 MB)"));
    }
    let clean = |s: &str, max: usize| -> String {
        s.chars()
            .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' || c == ' ' { c } else { '_' })
            .take(max)
            .collect::<String>()
            .trim()
            .to_string()
    };
    let p = Path::new(file_name);
    let stem = clean(p.file_stem().and_then(|s| s.to_str()).unwrap_or("file"), 60);
    let stem = if stem.is_empty() { "file".to_string() } else { stem };
    let ext = p.extension().and_then(|e| e.to_str()).map(|e| clean(e, 10).to_lowercase()).filter(|e| !e.is_empty());
    let name = match ext {
        Some(e) => format!("{}-{}.{}", stem, now_ms(), e),
        None => format!("{}-{}", stem, now_ms()),
    };
    let rel = format!("attachments/{owner_id}/{name}");
    atomic_write(&root.join(&rel), &crate::vault::seal(bytes)?)?;
    Ok(rel)
}

/// Anteprima SVG di un diagramma (sovrascritta a ogni salvataggio).
pub fn write_preview(root: &Path, owner_id: &str, bytes: &[u8]) -> HubResult<String> {
    check_id(owner_id)?;
    if bytes.len() > 20 * 1024 * 1024 {
        return Err(HubError::new("too_large", "Anteprima troppo grande"));
    }
    let rel = format!("attachments/{owner_id}/preview.svg");
    atomic_write(&root.join(&rel), &crate::vault::seal(bytes)?)?;
    Ok(rel)
}

/// Risolve un percorso relativo dentro la cartella dati, rifiutando qualsiasi uscita.
pub fn resolve_inside(root: &Path, rel: &str) -> HubResult<PathBuf> {
    let p = Path::new(rel);
    if p.is_absolute() || p.components().any(|c| !matches!(c, std::path::Component::Normal(_))) {
        return Err(HubError::new("invalid", "Percorso non valido"));
    }
    Ok(root.join(p))
}

// ---------------------------------------------------------------- stato della cartella

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageStatus {
    pub path: String,
    pub is_one_drive: bool,
    pub writable: bool,
    pub total_files: u32,
    /// File presenti solo online (segnaposto di "File su richiesta").
    pub online_only: u32,
    /// La cartella è impostata su "Mantieni sempre su questo dispositivo".
    pub pinned: bool,
    pub conflict_copies: u32,
    pub free_check: String,
}

pub fn is_one_drive_path(path: &Path) -> bool {
    let p = path.to_string_lossy().to_lowercase();
    ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"].iter().any(|k| {
        std::env::var(k)
            .ok()
            .filter(|v| !v.is_empty())
            .map(|v| p.starts_with(&v.to_lowercase()))
            .unwrap_or(false)
    }) || p.contains("\\onedrive")
}

#[cfg(windows)]
fn file_attrs(path: &Path) -> u32 {
    use std::os::windows::fs::MetadataExt;
    fs::symlink_metadata(path).map(|m| m.file_attributes()).unwrap_or(0)
}

#[cfg(not(windows))]
fn file_attrs(_path: &Path) -> u32 {
    0
}

const ATTR_OFFLINE: u32 = 0x0000_1000;
const ATTR_RECALL_ON_OPEN: u32 = 0x0004_0000;
const ATTR_PINNED: u32 = 0x0008_0000;
const ATTR_RECALL_ON_DATA_ACCESS: u32 = 0x0040_0000;

pub fn storage_status(root: &Path) -> StorageStatus {
    let mut total = 0;
    let mut online_only = 0;
    let mut conflict_copies = 0;
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        if let Ok(entries) = fs::read_dir(&dir) {
            for e in entries.flatten() {
                let path = e.path();
                let attrs = file_attrs(&path);
                if path.is_dir() {
                    if path.file_name().and_then(|n| n.to_str()) != Some("backups") {
                        stack.push(path);
                    }
                    continue;
                }
                total += 1;
                if attrs & (ATTR_OFFLINE | ATTR_RECALL_ON_OPEN | ATTR_RECALL_ON_DATA_ACCESS) != 0 {
                    online_only += 1;
                }
                let name = e.file_name().to_string_lossy().to_string();
                if name.ends_with(".json") && !name.starts_with('.') && name != "hub.json" && name != "settings.json" {
                    let parent = dir.file_name().and_then(|n| n.to_str()).unwrap_or("");
                    if COLLECTIONS.contains(&parent) {
                        let stem = name.trim_end_matches(".json");
                        let inner = read_json(&path).ok().and_then(|v| v.get("id").and_then(|i| i.as_str()).map(String::from));
                        if is_valid_item_file(&name).is_none() || inner.map(|i| i != stem).unwrap_or(false) {
                            conflict_copies += 1;
                        }
                    }
                }
            }
        }
    }
    let probe = root.join(".write-test");
    let writable = fs::write(&probe, b"ok").is_ok();
    let _ = fs::remove_file(probe);
    StorageStatus {
        path: root.to_string_lossy().to_string(),
        is_one_drive: is_one_drive_path(root),
        writable,
        total_files: total,
        online_only,
        pinned: file_attrs(root) & ATTR_PINNED != 0,
        conflict_copies,
        free_check: chrono::Local::now().format("%Y-%m-%d %H:%M").to_string(),
    }
}

/// Imposta "Mantieni sempre su questo dispositivo" (attributo +P di OneDrive) sulla cartella dati.
#[cfg(windows)]
pub fn pin_offline(root: &Path) -> HubResult<()> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let root_s = root.to_string_lossy().to_string();
    let status_root = std::process::Command::new("attrib")
        .args(["+P", "-U", &root_s])
        .creation_flags(CREATE_NO_WINDOW)
        .status()?;
    let status_all = std::process::Command::new("attrib")
        .args(["+P", "-U", "/S", "/D", &format!("{root_s}\\*")])
        .creation_flags(CREATE_NO_WINDOW)
        .status()?;
    if status_root.success() && status_all.success() {
        Ok(())
    } else {
        Err(HubError::new("pin_failed", "Impossibile impostare la disponibilità offline (la cartella è in OneDrive?)"))
    }
}

#[cfg(not(windows))]
pub fn pin_offline(_root: &Path) -> HubResult<()> {
    Err(HubError::new("unsupported", "Disponibile solo su Windows"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("ph-test-{name}-{}", now_ms()));
        ensure_structure(&p).unwrap();
        p
    }

    #[test]
    fn write_and_conflict() {
        let root = temp_root("conflict");
        let item = json!({"id": "a1", "rev": 1, "title": "x"});
        write_item(&root, "tasks", "a1", &item, None).unwrap();
        // creazione doppia rifiutata
        assert_eq!(write_item(&root, "tasks", "a1", &item, None).unwrap_err().code, "conflict");
        let item2 = json!({"id": "a1", "rev": 2, "title": "y"});
        write_item(&root, "tasks", "a1", &item2, Some(1)).unwrap();
        // revisione vecchia rifiutata
        let err = write_item(&root, "tasks", "a1", &item2, Some(1)).unwrap_err();
        assert_eq!(err.code, "conflict");
        assert_eq!(err.data.unwrap()["title"], "y");
        let loaded = load_all(&root).unwrap();
        assert_eq!(loaded.collections["tasks"].as_array().unwrap().len(), 1);
        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn saves_images_safely() {
        let root = temp_root("img");
        let rel = save_image(&root, "n1", "../../evil name.exe", b"abc").unwrap();
        assert!(rel.starts_with("attachments/n1/evil_name-") && rel.ends_with(".png"));
        assert!(root.join(&rel).exists());
        assert!(save_image(&root, "../x", "a.png", b"abc").is_err());
        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn rejects_traversal() {
        assert!(check_id("../x").is_err());
        assert!(check_collection("trash").is_err());
        let root = temp_root("trav");
        assert!(resolve_inside(&root, "../etc/passwd").is_err());
        assert!(resolve_inside(&root, "attachments/a/b.txt").is_ok());
        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn trash_roundtrip_and_conflict_copies() {
        let root = temp_root("trash");
        write_item(&root, "notes", "n1", &json!({"id":"n1","rev":1}), None).unwrap();
        trash_item(&root, "notes", "n1").unwrap();
        assert_eq!(list_trash(&root).unwrap().len(), 1);
        let restored = restore_item(&root, "notes", "n1").unwrap();
        assert_eq!(restored["rev"], 2);
        fs::write(root.join("notes").join("n1-DESKTOP-PC.json"), r#"{"id":"n1","rev":1}"#).unwrap();
        let loaded = load_all(&root).unwrap();
        assert_eq!(loaded.issues.len(), 1);
        fs::remove_dir_all(root).ok();
    }
}

//! Backup zip della cartella dati e ripristino.

use crate::storage::{HubError, HubResult};
use serde::Serialize;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

const KEEP_BACKUPS: usize = 30;
/// Cartelle/file esclusi dal backup.
const EXCLUDED: [&str; 3] = ["backups", ".lock", ".write-test"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub name: String,
    pub size: u64,
    pub created_ms: u64,
}

fn backups_dir(root: &Path) -> PathBuf {
    root.join("backups")
}

fn collect_files(root: &Path, dir: &Path, out: &mut Vec<PathBuf>) -> std::io::Result<()> {
    for e in fs::read_dir(dir)? {
        let e = e?;
        let name = e.file_name().to_string_lossy().to_string();
        if dir == root && EXCLUDED.contains(&name.as_str()) {
            continue;
        }
        if name.contains(".tmp-") {
            continue;
        }
        let path = e.path();
        if path.is_dir() {
            collect_files(root, &path, out)?;
        } else {
            out.push(path);
        }
    }
    Ok(())
}

/// Crea un backup zip; `label` finisce nel nome (es. "auto", "manuale", "pre-ripristino").
pub fn create_backup(root: &Path, label: &str) -> HubResult<String> {
    let dir = backups_dir(root);
    fs::create_dir_all(&dir)?;
    let safe_label: String = label.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect();
    let name = format!("backup-{}-{}.zip", chrono::Local::now().format("%Y%m%d-%H%M%S"), safe_label);
    let tmp = dir.join(format!(".{name}.tmp"));
    {
        let file = File::create(&tmp)?;
        let mut zip = zip::ZipWriter::new(file);
        let options = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        let mut files = Vec::new();
        collect_files(root, root, &mut files)?;
        let mut buf = Vec::new();
        for path in files {
            let rel = path.strip_prefix(root).map_err(|_| HubError::new("io", "Percorso non valido"))?;
            let rel_s = rel.to_string_lossy().replace('\\', "/");
            buf.clear();
            // Un file non leggibile (es. bloccato) non deve far fallire tutto il backup
            if File::open(&path).and_then(|mut f| f.read_to_end(&mut buf)).is_err() {
                continue;
            }
            zip.start_file(rel_s, options).map_err(|e| HubError::new("zip", e.to_string()))?;
            zip.write_all(&buf)?;
        }
        let f = zip.finish().map_err(|e| HubError::new("zip", e.to_string()))?;
        f.sync_all()?;
    }
    fs::rename(&tmp, dir.join(&name))?;
    prune(root);
    Ok(name)
}

fn prune(root: &Path) {
    if let Ok(mut list) = list_backups(root) {
        // più recenti per primi
        list.sort_by(|a, b| b.name.cmp(&a.name));
        for old in list.into_iter().skip(KEEP_BACKUPS) {
            let _ = fs::remove_file(backups_dir(root).join(old.name));
        }
    }
}

pub fn list_backups(root: &Path) -> HubResult<Vec<BackupInfo>> {
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(backups_dir(root)) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if !name.starts_with("backup-") || !name.ends_with(".zip") {
                continue;
            }
            let meta = e.metadata()?;
            let created_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.push(BackupInfo { name, size: meta.len(), created_ms });
        }
    }
    out.sort_by(|a, b| b.name.cmp(&a.name));
    Ok(out)
}

/// Backup automatico se l'ultimo ha più di `max_age_hours` ore.
pub fn auto_backup(root: &Path, max_age_hours: u64) -> HubResult<Option<String>> {
    let latest = list_backups(root)?.into_iter().map(|b| b.created_ms).max().unwrap_or(0);
    let age_ms = crate::storage::now_ms().saturating_sub(latest);
    if latest == 0 || age_ms > max_age_hours * 3_600_000 {
        Ok(Some(create_backup(root, "auto")?))
    } else {
        Ok(None)
    }
}

fn check_backup_name(name: &str) -> HubResult<()> {
    let ok = name.starts_with("backup-") && name.ends_with(".zip") && !name.contains(['/', '\\']) && !name.contains("..");
    if ok {
        Ok(())
    } else {
        Err(HubError::new("invalid", "Nome backup non valido"))
    }
}

/// Ripristina un backup: prima salva lo stato attuale, poi sostituisce le cartelle dati.
pub fn restore_backup(root: &Path, name: &str) -> HubResult<String> {
    check_backup_name(name)?;
    let src = backups_dir(root).join(name);
    // i backup creati prima dell'attivazione della cifratura sono cifrati per intero
    let bytes = crate::vault::open(fs::read(&src)?)?;
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(bytes)).map_err(|e| HubError::new("zip", format!("Backup illeggibile: {e}")))?;
    // Verifica che l'archivio sia un backup dell'app prima di toccare i dati
    if archive.by_name("hub.json").is_err() {
        return Err(HubError::new("invalid", "Il file non è un backup di Personal Hub"));
    }
    let current_header = crate::vault::header(root);
    let safety = create_backup(root, "pre-ripristino")?;
    for d in ["tasks", "projects", "events", "notes", "inbox", "diagrams", "devices", "subnets", "settings", "attachments", "trash", "conflicts"] {
        let p = root.join(d);
        if p.exists() {
            fs::remove_dir_all(&p)?;
        }
    }
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| HubError::new("zip", e.to_string()))?;
        let Some(rel) = entry.enclosed_name() else { continue };
        let out = root.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&out)?;
            continue;
        }
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut buf = Vec::new();
        entry.read_to_end(&mut buf)?;
        crate::storage::atomic_write(&out, &buf)?;
    }
    crate::storage::ensure_structure(root)?;
    // un backup di prima della cifratura non deve riportare i dati in chiaro
    if let Some(h) = current_header {
        if crate::vault::header(root).is_none() {
            crate::vault::put_header(root, h)?;
            crate::storage::encrypt_all(root)?;
        }
    }
    crate::vault::on_open(root);
    Ok(safety)
}

/// Cifra i backup rimasti in chiaro (creati prima dell'attivazione della cifratura).
pub fn seal_plain_backups(root: &Path) -> HubResult<u32> {
    let mut n = 0;
    for b in list_backups(root)? {
        let p = backups_dir(root).join(&b.name);
        let raw = fs::read(&p)?;
        if !crate::vault::is_encrypted_bytes(&raw) {
            crate::storage::atomic_write(&p, &crate::vault::seal(&raw)?)?;
            n += 1;
        }
    }
    Ok(n)
}

/// Copia un backup in un percorso scelto dall'utente.
pub fn export_backup(root: &Path, name: &str, dest: &Path) -> HubResult<()> {
    check_backup_name(name)?;
    fs::copy(backups_dir(root).join(name), dest)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn backup_and_restore() {
        let root = std::env::temp_dir().join(format!("ph-bk-{}", crate::storage::now_ms()));
        crate::storage::ensure_structure(&root).unwrap();
        crate::storage::write_item(&root, "tasks", "t1", &json!({"id":"t1","rev":1,"title":"uno"}), None).unwrap();
        let name = create_backup(&root, "manuale").unwrap();
        crate::storage::write_item(&root, "tasks", "t1", &json!({"id":"t1","rev":2,"title":"due"}), Some(1)).unwrap();
        crate::storage::write_item(&root, "tasks", "t2", &json!({"id":"t2","rev":1}), None).unwrap();
        restore_backup(&root, &name).unwrap();
        let loaded = crate::storage::load_all(&root).unwrap();
        let tasks = loaded.collections["tasks"].as_array().unwrap();
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0]["title"], "uno");
        assert!(list_backups(&root).unwrap().len() >= 2);
        assert!(restore_backup(&root, "../x.zip").is_err());
        fs::remove_dir_all(root).ok();
    }
}

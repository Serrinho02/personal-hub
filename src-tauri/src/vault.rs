//! Cifratura della cartella dati.
//!
//! - Una chiave dati casuale (256 bit) cifra ogni file con AES-256-GCM.
//! - La chiave dati è salvata in `hub.json` solo "avvolta": cifrata con una chiave derivata dalla
//!   password (Argon2id) e, separatamente, con un codice di recupero mostrato una sola volta.
//! - Cambiare password riavvolge la chiave dati: i file non vanno riscritti.
//! - "Ricorda su questo PC" salva la chiave dati nel Gestore credenziali di Windows (protetto da
//!   DPAPI, legato all'utente Windows): mai nella cartella dati, quindi mai su OneDrive.
//!
//! Formato di un file cifrato: `PHE1` + nonce (12 byte) + testo cifrato con tag GCM.

use crate::storage::{HubError, HubResult};
use aes_gcm::aead::{Aead, AeadCore, KeyInit, OsRng, Payload};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::path::Path;
use std::sync::Mutex;
use zeroize::Zeroizing;

const MAGIC: &[u8; 4] = b"PHE1";
const AAD: &[u8] = b"personal-hub/v1";
const KDF_M_KIB: u32 = 64 * 1024;
const KDF_T: u32 = 3;
const KDF_P: u32 = 1;

struct State {
    /// La cartella aperta è cifrata: senza chiave nessuna lettura o scrittura di contenuti.
    required: bool,
    key: Option<Zeroizing<[u8; 32]>>,
    key_id: Option<String>,
}

#[cfg(not(test))]
static STATE: Mutex<State> = Mutex::new(State { required: false, key: None, key_id: None });

#[cfg(not(test))]
fn with_state<R>(f: impl FnOnce(&mut State) -> R) -> R {
    f(&mut STATE.lock().unwrap())
}

// nei test ogni thread ha il suo stato: i test in parallelo non si disturbano
#[cfg(test)]
thread_local! {
    static STATE: std::cell::RefCell<State> = const { std::cell::RefCell::new(State { required: false, key: None, key_id: None }) };
}

#[cfg(test)]
fn with_state<R>(f: impl FnOnce(&mut State) -> R) -> R {
    STATE.with(|s| f(&mut s.borrow_mut()))
}

fn sealed() -> HubError {
    HubError::new("sealed", "I dati sono cifrati: sblocca Personal Hub con la password")
}

fn random<const N: usize>() -> [u8; N] {
    use aes_gcm::aead::rand_core::RngCore;
    let mut b = [0u8; N];
    OsRng.fill_bytes(&mut b);
    b
}

fn cipher(key: &[u8; 32]) -> Aes256Gcm {
    Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key))
}

fn encrypt_with(key: &[u8; 32], plain: &[u8]) -> HubResult<Vec<u8>> {
    let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
    let ct = cipher(key)
        .encrypt(&nonce, Payload { msg: plain, aad: AAD })
        .map_err(|_| HubError::new("crypto", "Cifratura non riuscita"))?;
    let mut out = Vec::with_capacity(4 + 12 + ct.len());
    out.extend_from_slice(MAGIC);
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&ct);
    Ok(out)
}

fn decrypt_with(key: &[u8; 32], data: &[u8]) -> HubResult<Vec<u8>> {
    if data.len() < 4 + 12 + 16 || &data[..4] != MAGIC {
        return Err(HubError::new("crypto", "File cifrato non valido"));
    }
    let nonce = Nonce::from_slice(&data[4..16]);
    cipher(key)
        .decrypt(nonce, Payload { msg: &data[16..], aad: AAD })
        .map_err(|_| HubError::new("crypto", "Impossibile decifrare: chiave errata o file danneggiato"))
}

pub fn is_encrypted_bytes(data: &[u8]) -> bool {
    data.len() >= 4 && &data[..4] == MAGIC
}

/// Prepara i byte da scrivere su disco (cifrati se la cartella è protetta).
pub fn seal(plain: &[u8]) -> HubResult<Vec<u8>> {
    let (key, required) = with_state(|st| (st.key.clone(), st.required));
    match (key, required) {
        (Some(k), _) => encrypt_with(&k, plain),
        (None, true) => Err(sealed()),
        (None, false) => Ok(plain.to_vec()),
    }
}

/// Legge byte dal disco: decifra se serve, lascia passare i file in chiaro (cartelle non protette
/// o file non ancora convertiti, che verranno cifrati al prossimo salvataggio).
pub fn open(data: Vec<u8>) -> HubResult<Vec<u8>> {
    if !is_encrypted_bytes(&data) {
        return Ok(data);
    }
    match with_state(|st| st.key.clone()) {
        Some(k) => decrypt_with(&k, &data),
        None => Err(sealed()),
    }
}

// ---------------------------------------------------------------- intestazione in hub.json

fn kdf(password: &str, salt: &[u8], m: u32, t: u32, p: u32) -> HubResult<Zeroizing<[u8; 32]>> {
    let params = Params::new(m, t, p, Some(32)).map_err(|_| HubError::new("crypto", "Parametri KDF non validi"))?;
    let mut out = Zeroizing::new([0u8; 32]);
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(password.as_bytes(), salt, out.as_mut())
        .map_err(|_| HubError::new("crypto", "Derivazione della chiave non riuscita"))?;
    Ok(out)
}

fn recovery_kek(code: &str) -> Zeroizing<[u8; 32]> {
    let normalized: String = code.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_uppercase();
    let mut h = Sha256::new();
    h.update(b"personal-hub-recovery/v1");
    h.update(normalized.as_bytes());
    Zeroizing::new(h.finalize().into())
}

/// Codice di recupero leggibile: 24 caratteri in gruppi di 4 (alfabeto senza 0/O/1/I).
fn new_recovery_code() -> String {
    const ALPHA: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let bytes = random::<24>();
    let chars: Vec<char> = bytes.iter().map(|b| ALPHA[(*b as usize) % ALPHA.len()] as char).collect();
    chars.chunks(4).map(|c| c.iter().collect::<String>()).collect::<Vec<_>>().join("-")
}

fn read_manifest(root: &Path) -> HubResult<Value> {
    let text = std::fs::read_to_string(root.join("hub.json"))?;
    Ok(serde_json::from_str(text.trim_start_matches('\u{feff}'))?)
}

fn write_manifest(root: &Path, v: &Value) -> HubResult<()> {
    let mut text = serde_json::to_string_pretty(v)?;
    text.push('\n');
    crate::storage::atomic_write(&root.join("hub.json"), text.as_bytes())
}

pub fn header(root: &Path) -> Option<Value> {
    read_manifest(root).ok().and_then(|m| m.get("encryption").cloned()).filter(|e| e.is_object())
}

fn b64(v: &Value, k: &str) -> HubResult<Vec<u8>> {
    v.get(k)
        .and_then(|x| x.as_str())
        .and_then(|s| B64.decode(s).ok())
        .ok_or_else(|| HubError::new("crypto", "Intestazione di cifratura danneggiata"))
}

fn unwrap_key(kek: &[u8; 32], wrapped: &[u8]) -> HubResult<Zeroizing<[u8; 32]>> {
    let raw = Zeroizing::new(decrypt_with(kek, wrapped)?);
    if raw.len() != 32 {
        return Err(HubError::new("crypto", "Chiave dati non valida"));
    }
    let mut k = Zeroizing::new([0u8; 32]);
    k.copy_from_slice(&raw);
    Ok(k)
}

fn password_kek(h: &Value, password: &str) -> HubResult<Zeroizing<[u8; 32]>> {
    let salt = b64(h, "salt")?;
    let m = h.get("m").and_then(|x| x.as_u64()).unwrap_or(KDF_M_KIB as u64) as u32;
    let t = h.get("t").and_then(|x| x.as_u64()).unwrap_or(KDF_T as u64) as u32;
    let p = h.get("p").and_then(|x| x.as_u64()).unwrap_or(KDF_P as u64) as u32;
    kdf(password, &salt, m, t, p)
}

fn wrap_with_password(password: &str, dek: &[u8; 32]) -> HubResult<Value> {
    let salt = random::<16>();
    let kek = kdf(password, &salt, KDF_M_KIB, KDF_T, KDF_P)?;
    Ok(json!({
        "kdf": "argon2id", "m": KDF_M_KIB, "t": KDF_T, "p": KDF_P,
        "salt": B64.encode(salt),
        "wrapped": B64.encode(encrypt_with(&kek, dek)?),
    }))
}

fn check_password(p: &str) -> HubResult<()> {
    if p.chars().count() < 8 {
        return Err(HubError::new("weak_password", "La password deve avere almeno 8 caratteri"));
    }
    Ok(())
}

// ---------------------------------------------------------------- stato

/// Da chiamare quando si apre una cartella: azzera la chiave se la cartella è diversa o non cifrata.
pub fn on_open(root: &Path) {
    let h = header(root);
    let id = h.as_ref().and_then(|h| h.get("keyId")).and_then(|v| v.as_str()).map(String::from);
    with_state(|st| {
        st.required = h.is_some();
        if st.key_id != id || id.is_none() {
            st.key = None;
            st.key_id = None;
        }
    });
}

pub fn status(root: &Path) -> Value {
    let h = header(root);
    let has_key = with_state(|st| st.key.is_some());
    let key_id = h.as_ref().and_then(|h| h.get("keyId")).and_then(|v| v.as_str()).unwrap_or("").to_string();
    json!({
        "encrypted": h.is_some(),
        "unlocked": h.is_some() && has_key,
        "remembered": h.is_some() && remembered(&key_id),
        "rememberSupported": cfg!(windows),
    })
}

pub fn is_sealed() -> bool {
    with_state(|st| st.required && st.key.is_none())
}

fn set_key(key: Zeroizing<[u8; 32]>, key_id: String) {
    with_state(|st| {
        st.key = Some(key);
        st.key_id = Some(key_id);
        st.required = true;
    });
}

pub fn lock() {
    with_state(|st| st.key = None);
}

fn key_id_of(h: &Value) -> HubResult<String> {
    h.get("keyId").and_then(|v| v.as_str()).map(String::from).ok_or_else(|| HubError::new("crypto", "Intestazione di cifratura danneggiata"))
}

pub fn unlock(root: &Path, password: &str, remember: bool) -> HubResult<()> {
    let h = header(root).ok_or_else(|| HubError::new("not_encrypted", "La cartella non è cifrata"))?;
    let kek = password_kek(&h, password)?;
    let dek = unwrap_key(&kek, &b64(&h, "wrapped")?).map_err(|_| HubError::new("wrong_password", "Password errata"))?;
    let id = key_id_of(&h)?;
    if remember {
        remember_key(&id, &dek)?;
    }
    set_key(dek, id);
    Ok(())
}

/// Prova lo sblocco con la chiave ricordata su questo PC.
pub fn try_remembered(root: &Path) -> bool {
    let Some(h) = header(root) else { return false };
    let Ok(id) = key_id_of(&h) else { return false };
    let Some(dek) = recall_key(&id) else { return false };
    // verifica che la chiave sia quella giusta: deve aprire il codice di controllo
    let ok = b64(&h, "check").ok().map(|c| decrypt_with(&dek, &c).is_ok()).unwrap_or(false);
    if ok {
        set_key(dek, id);
    }
    ok
}

fn current_key() -> HubResult<Zeroizing<[u8; 32]>> {
    with_state(|st| st.key.clone()).ok_or_else(sealed)
}

/// Attiva la cifratura su una cartella in chiaro. Restituisce il codice di recupero.
/// `encrypt_all` riscrive i file esistenti (chiamata dal chiamante dopo aver fatto un backup).
pub fn enable(root: &Path, password: &str) -> HubResult<String> {
    check_password(password)?;
    if header(root).is_some() {
        return Err(HubError::new("already", "La cartella è già cifrata"));
    }
    let dek = Zeroizing::new(random::<32>());
    let code = new_recovery_code();
    let mut h = wrap_with_password(password, &dek)?;
    h["v"] = json!(1);
    h["cipher"] = json!("aes-256-gcm");
    h["keyId"] = json!(hex(&random::<8>()));
    h["recovery"] = json!(B64.encode(encrypt_with(&recovery_kek(&code), &dek[..])?));
    h["check"] = json!(B64.encode(encrypt_with(&dek, b"personal-hub")?));
    h["createdAt"] = json!(chrono::Local::now().to_rfc3339());
    let id = key_id_of(&h)?;
    // prima la chiave in memoria, poi l'intestazione: se la scrittura fallisce non cambia nulla su disco
    let mut m = read_manifest(root)?;
    m["encryption"] = h;
    set_key(dek, id);
    if let Err(e) = write_manifest(root, &m) {
        with_state(|st| {
            st.key = None;
            st.key_id = None;
            st.required = false;
        });
        return Err(e);
    }
    Ok(code)
}

pub fn change_password(root: &Path, old: &str, new: &str) -> HubResult<()> {
    check_password(new)?;
    let h = header(root).ok_or_else(|| HubError::new("not_encrypted", "La cartella non è cifrata"))?;
    let dek = unwrap_key(&*password_kek(&h, old)?, &b64(&h, "wrapped")?).map_err(|_| HubError::new("wrong_password", "Password attuale errata"))?;
    rewrap(root, h, &dek, new)
}

/// Codice di recupero: imposta una nuova password e sblocca.
pub fn recover(root: &Path, code: &str, new: &str) -> HubResult<()> {
    check_password(new)?;
    let h = header(root).ok_or_else(|| HubError::new("not_encrypted", "La cartella non è cifrata"))?;
    let dek = unwrap_key(&recovery_kek(code), &b64(&h, "recovery")?).map_err(|_| HubError::new("wrong_code", "Codice di recupero errato"))?;
    let id = key_id_of(&h)?;
    rewrap(root, h, &dek, new)?;
    set_key(dek, id);
    Ok(())
}

fn rewrap(root: &Path, mut h: Value, dek: &[u8; 32], new: &str) -> HubResult<()> {
    let w = wrap_with_password(new, dek)?;
    for k in ["kdf", "m", "t", "p", "salt", "wrapped"] {
        h[k] = w[k].clone();
    }
    let mut m = read_manifest(root)?;
    m["encryption"] = h;
    write_manifest(root, &m)
}

/// Nuovo codice di recupero (richiede la cartella sbloccata).
pub fn new_recovery(root: &Path) -> HubResult<String> {
    let dek = current_key()?;
    let mut h = header(root).ok_or_else(|| HubError::new("not_encrypted", "La cartella non è cifrata"))?;
    let code = new_recovery_code();
    h["recovery"] = json!(B64.encode(encrypt_with(&recovery_kek(&code), &dek[..])?));
    let mut m = read_manifest(root)?;
    m["encryption"] = h;
    write_manifest(root, &m)?;
    Ok(code)
}

/// Rimette un'intestazione di cifratura (usato dal ripristino dei backup).
pub fn put_header(root: &Path, h: Value) -> HubResult<()> {
    let mut m = read_manifest(root)?;
    m["encryption"] = h;
    write_manifest(root, &m)
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

// ---------------------------------------------------------------- "ricorda su questo PC"

#[cfg(windows)]
fn entry(key_id: &str) -> Option<keyring::Entry> {
    keyring::Entry::new("PersonalHub", &format!("vault-{key_id}")).ok()
}

#[cfg(windows)]
fn remember_key(key_id: &str, dek: &[u8; 32]) -> HubResult<()> {
    entry(key_id)
        .ok_or_else(|| HubError::new("keyring", "Gestore credenziali non disponibile"))?
        .set_secret(dek)
        .map_err(|e| HubError::new("keyring", format!("Impossibile salvare nel Gestore credenziali: {e}")))
}

#[cfg(windows)]
fn recall_key(key_id: &str) -> Option<Zeroizing<[u8; 32]>> {
    let s = Zeroizing::new(entry(key_id)?.get_secret().ok()?);
    if s.len() != 32 {
        return None;
    }
    let mut k = Zeroizing::new([0u8; 32]);
    k.copy_from_slice(&s);
    Some(k)
}

#[cfg(windows)]
fn remembered(key_id: &str) -> bool {
    !key_id.is_empty() && entry(key_id).map(|e| e.get_secret().is_ok()).unwrap_or(false)
}

#[cfg(windows)]
pub fn forget(root: &Path) {
    if let Some(id) = header(root).and_then(|h| h.get("keyId").and_then(|v| v.as_str()).map(String::from)) {
        if let Some(e) = entry(&id) {
            let _ = e.delete_credential();
        }
    }
}

#[cfg(not(windows))]
fn remember_key(_key_id: &str, _dek: &[u8; 32]) -> HubResult<()> {
    Err(HubError::new("unsupported", "\"Ricorda su questo PC\" è disponibile solo su Windows"))
}

#[cfg(not(windows))]
fn recall_key(_key_id: &str) -> Option<Zeroizing<[u8; 32]>> {
    None
}

#[cfg(not(windows))]
fn remembered(_key_id: &str) -> bool {
    false
}

#[cfg(not(windows))]
pub fn forget(_root: &Path) {}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("ph-vault-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        crate::storage::ensure_structure(&d).unwrap();
        d
    }

    /// Strumento per le prove manuali: cifra la cartella indicata in PH_FIXTURE con la password PH_PASSWORD.
    #[test]
    #[ignore]
    fn cifra_cartella_di_prova() {
        let dir = std::path::PathBuf::from(std::env::var("PH_FIXTURE").expect("PH_FIXTURE"));
        let pw = std::env::var("PH_PASSWORD").expect("PH_PASSWORD");
        on_open(&dir);
        let code = enable(&dir, &pw).unwrap();
        let n = crate::storage::encrypt_all(&dir).unwrap();
        crate::backup::seal_plain_backups(&dir).unwrap();
        println!("codice di recupero: {code} · file cifrati: {n}");
    }

    #[test]
    fn ciclo_completo() {
        // un solo test: lo stato della chiave è globale al processo
        let root = tmp("ciclo");
        on_open(&root);
        assert_eq!(seal(b"chiaro").unwrap(), b"chiaro");
        let code = enable(&root, "password-lunga").unwrap();
        let enc = seal(br#"{"id":"a"}"#).unwrap();
        assert!(is_encrypted_bytes(&enc));
        assert_eq!(open(enc.clone()).unwrap(), br#"{"id":"a"}"#);
        // bloccata: niente letture né scritture
        lock();
        assert_eq!(open(enc.clone()).unwrap_err().code, "sealed");
        assert_eq!(seal(b"x").unwrap_err().code, "sealed");
        assert_eq!(unlock(&root, "sbagliata!", false).unwrap_err().code, "wrong_password");
        unlock(&root, "password-lunga", false).unwrap();
        assert_eq!(open(enc.clone()).unwrap(), br#"{"id":"a"}"#);
        // cambio password: i file restano leggibili
        change_password(&root, "password-lunga", "nuova-password").unwrap();
        lock();
        unlock(&root, "nuova-password", false).unwrap();
        assert_eq!(open(enc.clone()).unwrap(), br#"{"id":"a"}"#);
        // recupero con il codice
        lock();
        recover(&root, &code.to_lowercase(), "terza-password").unwrap();
        assert_eq!(open(enc.clone()).unwrap(), br#"{"id":"a"}"#);
        assert!(recover(&root, "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF", "quarta-password").is_err());
        // file in chiaro ancora leggibili
        assert_eq!(open(b"{}".to_vec()).unwrap(), b"{}");
        // integrazione con i file: scritti cifrati, letti in chiaro, conversione dei vecchi file
        let item = json!({"id": "t1", "rev": 1, "title": "segreto"});
        crate::storage::write_item(&root, "tasks", "t1", &item, None).unwrap();
        let disk = std::fs::read(root.join("tasks/t1.json")).unwrap();
        assert!(is_encrypted_bytes(&disk));
        assert!(!String::from_utf8_lossy(&disk).contains("segreto"));
        std::fs::write(root.join("notes/n1.json"), br#"{"id":"n1","rev":1,"title":"vecchia"}"#).unwrap();
        assert_eq!(crate::storage::encrypt_all(&root).unwrap(), 1);
        assert!(is_encrypted_bytes(&std::fs::read(root.join("notes/n1.json")).unwrap()));
        let all = crate::storage::load_all(&root).unwrap();
        assert_eq!(all.collections["tasks"][0]["title"], "segreto");
        assert_eq!(all.collections["notes"][0]["title"], "vecchia");
        // backup e ripristino restano cifrati
        let name = crate::backup::create_backup(&root, "test").unwrap();
        crate::backup::restore_backup(&root, &name).unwrap();
        assert!(is_encrypted_bytes(&std::fs::read(root.join("tasks/t1.json")).unwrap()));
        lock();
        assert_eq!(crate::storage::load_all(&root).err().map(|e| e.code).as_deref(), Some("sealed"));
        unlock(&root, "terza-password", false).unwrap();
        // password corta rifiutata
        assert_eq!(change_password(&root, "terza-password", "corta").unwrap_err().code, "weak_password");
        let _ = std::fs::remove_dir_all(&root);
    }
}

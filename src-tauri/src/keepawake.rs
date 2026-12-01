//! Mantieni attivo il PC (funzione nascosta): impedisce sospensione e spegnimento dello schermo,
//! con presenza simulata opzionale (Maiusc premuto e rilasciato) e micro-movimento del mouse.
//! Modalità: infinito, durata in minuti, fino a un orario, finché un processo è aperto;
//! avvio programmato a un orario. Tutto gira in un thread dedicato e resta in memoria:
//! niente viene scritto su disco o nella cartella dati.

use chrono::{Local, NaiveTime, TimeZone};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::Duration;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    /// "infinite" | "minutes" | "until" | "process"
    pub mode: String,
    #[serde(default)]
    pub minutes: u32,
    /// "HH:MM"
    #[serde(default)]
    pub until: String,
    #[serde(default)]
    pub process: String,
    /// avvio programmato "HH:MM"
    #[serde(default)]
    pub start_at: Option<String>,
    #[serde(default = "yes")]
    pub display: bool,
    #[serde(default = "yes")]
    pub presence: bool,
    #[serde(default)]
    pub mouse: bool,
    #[serde(default = "default_tick")]
    pub tick: u32,
}
fn yes() -> bool {
    true
}
fn default_tick() -> u32 {
    15
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// "idle" | "waiting" | "running" | "paused"
    pub state: String,
    pub mode: String,
    pub process: String,
    /// millisecondi epoch
    pub starts_at: Option<i64>,
    pub ends_at: Option<i64>,
    pub started_at: Option<i64>,
    /// secondi rimasti in pausa (durata)
    pub remaining: Option<i64>,
    pub log: Vec<String>,
    pub platform: String,
}

struct Inner {
    state: &'static str,
    cfg: Option<Config>,
    starts_at: Option<i64>,
    ends_at: Option<i64>,
    started_at: Option<i64>,
    remaining: Option<i64>,
    generation: u64,
    log: VecDeque<String>,
}

fn inner() -> &'static Mutex<Inner> {
    static I: OnceLock<Mutex<Inner>> = OnceLock::new();
    I.get_or_init(|| {
        Mutex::new(Inner { state: "idle", cfg: None, starts_at: None, ends_at: None, started_at: None, remaining: None, generation: 0, log: VecDeque::new() })
    })
}

fn now_ms() -> i64 {
    Local::now().timestamp_millis()
}

fn push_log(i: &mut Inner, msg: impl AsRef<str>) {
    i.log.push_back(format!("[{}] {}", Local::now().format("%H:%M:%S"), msg.as_ref()));
    while i.log.len() > 200 {
        i.log.pop_front();
    }
}

/// Prossima occorrenza di HH:MM (oggi se non è ancora passata, altrimenti domani).
pub fn next_time(hhmm: &str) -> Result<i64, String> {
    let t = NaiveTime::parse_from_str(hhmm.trim(), "%H:%M").map_err(|_| format!("Orario non valido: {hhmm}"))?;
    let now = Local::now();
    let mut target = now.date_naive().and_time(t);
    if target <= now.naive_local() {
        target += chrono::Duration::days(1);
    }
    Local
        .from_local_datetime(&target)
        .earliest()
        .map(|d| d.timestamp_millis())
        .ok_or_else(|| "Orario non valido (cambio dell'ora legale)".to_string())
}

fn compute_end(cfg: &Config) -> Result<Option<i64>, String> {
    match cfg.mode.as_str() {
        "minutes" => {
            if cfg.minutes == 0 {
                return Err("Indica una durata in minuti".into());
            }
            Ok(Some(now_ms() + cfg.minutes as i64 * 60_000))
        }
        "until" => Ok(Some(next_time(&cfg.until)?)),
        "process" => {
            if cfg.process.trim().is_empty() {
                return Err("Indica il nome del processo (es. teams.exe)".into());
            }
            Ok(None)
        }
        _ => Ok(None),
    }
}

// ------------------------------------------------------------------ comandi

pub fn start(cfg: Config) -> Result<Status, String> {
    let mut i = inner().lock().unwrap();
    if i.state == "running" || i.state == "waiting" || i.state == "paused" {
        return Err("Già attivo: fermalo prima di riavviarlo".into());
    }
    let ends = compute_end(&cfg)?; // valida subito
    i.generation += 1;
    let gen = i.generation;
    if let Some(at) = cfg.start_at.as_deref().filter(|s| !s.trim().is_empty()) {
        let when = next_time(at)?;
        i.state = "waiting";
        i.starts_at = Some(when);
        i.ends_at = None;
        push_log(&mut i, format!("Avvio programmato alle {}", at.trim()));
    } else {
        i.state = "running";
        i.starts_at = None;
        i.ends_at = ends;
        i.started_at = Some(now_ms());
        push_log(&mut i, describe(&cfg));
    }
    i.remaining = None;
    i.cfg = Some(cfg);
    drop(i);
    thread::Builder::new().name("keep-awake".into()).spawn(move || worker(gen)).map_err(|e| e.to_string())?;
    Ok(status())
}

pub fn pause() -> Status {
    let mut i = inner().lock().unwrap();
    if i.state == "running" {
        i.state = "paused";
        if i.cfg.as_ref().map(|c| c.mode == "minutes").unwrap_or(false) {
            i.remaining = i.ends_at.map(|e| ((e - now_ms()) / 1000).max(0));
        }
        push_log(&mut i, "Sospeso");
    }
    drop(i);
    status()
}

pub fn resume() -> Status {
    let mut i = inner().lock().unwrap();
    if i.state == "paused" {
        if let Some(r) = i.remaining.take() {
            i.ends_at = Some(now_ms() + r * 1000);
        }
        i.state = "running";
        push_log(&mut i, "Ripreso");
    }
    drop(i);
    status()
}

pub fn stop() -> Status {
    let mut i = inner().lock().unwrap();
    if i.state != "idle" {
        let was = i.state;
        i.state = "idle";
        i.generation += 1; // il thread se ne accorge e rilascia il blocco
        i.starts_at = None;
        i.ends_at = None;
        i.remaining = None;
        i.started_at = None;
        push_log(&mut i, if was == "waiting" { "Attesa annullata" } else { "Fermato" });
    }
    drop(i);
    status()
}

pub fn status() -> Status {
    let i = inner().lock().unwrap();
    let cfg = i.cfg.clone();
    Status {
        state: i.state.to_string(),
        mode: cfg.as_ref().map(|c| c.mode.clone()).unwrap_or_default(),
        process: cfg.as_ref().map(|c| c.process.clone()).unwrap_or_default(),
        starts_at: i.starts_at,
        ends_at: i.ends_at,
        started_at: i.started_at,
        remaining: i.remaining,
        log: i.log.iter().cloned().collect(),
        platform: std::env::consts::OS.to_string(),
    }
}

fn describe(c: &Config) -> String {
    let what = match c.mode.as_str() {
        "minutes" => format!("per {} minuti", c.minutes),
        "until" => format!("fino alle {}", c.until.trim()),
        "process" => format!("finché «{}» è aperto", c.process.trim()),
        _ => "senza limite".to_string(),
    };
    format!(
        "Attivo {what} · rinnovo ogni {}s · schermo {} · presenza {} · mouse {}",
        c.tick.max(5),
        if c.display { "acceso" } else { "libero" },
        if c.presence { "sì" } else { "no" },
        if c.mouse { "sì" } else { "no" }
    )
}

// ------------------------------------------------------------------ thread di lavoro

fn worker(gen: u64) {
    let mut os = Backend::new();
    let mut active = false;
    let mut since_tick = u32::MAX; // primo giro subito
    loop {
        let (state, cfg, ends_at, starts_at) = {
            let i = inner().lock().unwrap();
            if i.generation != gen {
                break;
            }
            (i.state, i.cfg.clone(), i.ends_at, i.starts_at)
        };
        let Some(cfg) = cfg else { break };
        let now = now_ms();
        match state {
            "waiting" => {
                if starts_at.map(|s| now >= s).unwrap_or(true) {
                    let mut i = inner().lock().unwrap();
                    if i.generation != gen {
                        break;
                    }
                    match compute_end(&cfg) {
                        Ok(e) => {
                            i.state = "running";
                            i.ends_at = e;
                            i.started_at = Some(now);
                            i.starts_at = None;
                            push_log(&mut i, describe(&cfg));
                        }
                        Err(e) => {
                            push_log(&mut i, e);
                            i.state = "idle";
                            break;
                        }
                    }
                    continue;
                }
            }
            "paused" => {
                if active {
                    os.release();
                    active = false;
                }
            }
            "running" => {
                if !active {
                    if let Err(e) = os.acquire(cfg.display) {
                        let mut i = inner().lock().unwrap();
                        push_log(&mut i, format!("Errore: {e}"));
                        i.state = "idle";
                        break;
                    }
                    active = true;
                    since_tick = u32::MAX;
                }
                if let Some(end) = ends_at {
                    if now >= end {
                        let mut i = inner().lock().unwrap();
                        if i.generation == gen {
                            push_log(&mut i, "Tempo scaduto");
                            i.state = "idle";
                            i.ends_at = None;
                            i.started_at = None;
                        }
                        break;
                    }
                }
                let tick = cfg.tick.clamp(5, 600);
                if since_tick >= tick {
                    since_tick = 0;
                    if cfg.mode == "process" && !process_running(cfg.process.trim()) {
                        let mut i = inner().lock().unwrap();
                        if i.generation == gen {
                            push_log(&mut i, format!("«{}» non è più aperto: fermato", cfg.process.trim()));
                            i.state = "idle";
                            i.started_at = None;
                        }
                        break;
                    }
                    os.refresh(cfg.display);
                    if cfg.presence {
                        os.presence();
                    }
                    if cfg.mouse {
                        os.nudge_mouse();
                    }
                }
            }
            _ => break,
        }
        thread::sleep(Duration::from_secs(1));
        since_tick = since_tick.saturating_add(1);
    }
    if active {
        os.release();
    }
}

fn process_running(name: &str) -> bool {
    if name.is_empty() {
        return false;
    }
    let needle = name.to_lowercase();
    #[cfg(windows)]
    let out = {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("tasklist").args(["/FO", "CSV", "/NH"]).creation_flags(0x0800_0000).output()
    };
    #[cfg(not(windows))]
    let out = std::process::Command::new("ps").args(["-A", "-o", "comm="]).output();
    match out {
        Ok(o) => String::from_utf8_lossy(&o.stdout).to_lowercase().contains(&needle),
        // se non si può controllare non si ferma per errore
        Err(_) => true,
    }
}

// ------------------------------------------------------------------ sistema operativo

#[cfg(windows)]
mod win {
    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct KeybdInput {
        pub vk: u16,
        pub scan: u16,
        pub flags: u32,
        pub time: u32,
        pub extra: usize,
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct MouseInput {
        pub dx: i32,
        pub dy: i32,
        pub data: u32,
        pub flags: u32,
        pub time: u32,
        pub extra: usize,
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    pub union InputUnion {
        pub mi: MouseInput,
        pub ki: KeybdInput,
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    pub struct Input {
        pub kind: u32,
        pub u: InputUnion,
    }
    pub const INPUT_MOUSE: u32 = 0;
    pub const INPUT_KEYBOARD: u32 = 1;
    pub const KEYEVENTF_KEYUP: u32 = 0x0002;
    pub const KEYEVENTF_SCANCODE: u32 = 0x0008;
    pub const MOUSEEVENTF_MOVE: u32 = 0x0001;
    pub const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;
    pub const ES_DISPLAY_REQUIRED: u32 = 0x0000_0002;
    pub const ES_CONTINUOUS: u32 = 0x8000_0000;

    #[link(name = "kernel32")]
    extern "system" {
        pub fn SetThreadExecutionState(flags: u32) -> u32;
    }
    #[link(name = "user32")]
    extern "system" {
        pub fn SendInput(count: u32, inputs: *const Input, size: i32) -> u32;
    }

    pub fn send(inputs: &[Input]) -> bool {
        unsafe { SendInput(inputs.len() as u32, inputs.as_ptr(), std::mem::size_of::<Input>() as i32) == inputs.len() as u32 }
    }
    pub fn key(scan: u16, up: bool) -> Input {
        Input { kind: INPUT_KEYBOARD, u: InputUnion { ki: KeybdInput { vk: 0, scan, flags: KEYEVENTF_SCANCODE | if up { KEYEVENTF_KEYUP } else { 0 }, time: 0, extra: 0 } } }
    }
    pub fn mouse(dx: i32, dy: i32) -> Input {
        Input { kind: INPUT_MOUSE, u: InputUnion { mi: MouseInput { dx, dy, data: 0, flags: MOUSEEVENTF_MOVE, time: 0, extra: 0 } } }
    }
}

/// Lo stato di esecuzione di Windows vale per il thread che lo imposta: tutto avviene nel thread di lavoro.
struct Backend {
    #[cfg(not(windows))]
    child: Option<std::process::Child>,
}

impl Backend {
    fn new() -> Self {
        Backend {
            #[cfg(not(windows))]
            child: None,
        }
    }

    #[cfg(windows)]
    fn flags(display: bool) -> u32 {
        win::ES_CONTINUOUS | win::ES_SYSTEM_REQUIRED | if display { win::ES_DISPLAY_REQUIRED } else { 0 }
    }

    #[cfg(windows)]
    fn acquire(&mut self, display: bool) -> Result<(), String> {
        if unsafe { win::SetThreadExecutionState(Self::flags(display)) } == 0 {
            return Err("SetThreadExecutionState non riuscito".into());
        }
        Ok(())
    }
    #[cfg(windows)]
    fn refresh(&mut self, display: bool) {
        unsafe { win::SetThreadExecutionState(Self::flags(display)) };
    }
    #[cfg(windows)]
    fn release(&mut self) {
        unsafe { win::SetThreadExecutionState(win::ES_CONTINUOUS) };
    }
    #[cfg(windows)]
    fn presence(&mut self) {
        // Maiusc sinistro premuto e rilasciato: non scrive nulla ma conta come attività dell'utente
        win::send(&[win::key(0x2A, false), win::key(0x2A, true)]);
    }
    #[cfg(windows)]
    fn nudge_mouse(&mut self) {
        win::send(&[win::mouse(0, 1), win::mouse(0, -1)]);
    }

    #[cfg(not(windows))]
    fn acquire(&mut self, display: bool) -> Result<(), String> {
        use std::process::{Command, Stdio};
        let child = if cfg!(target_os = "macos") {
            Command::new("caffeinate").arg(if display { "-dimsu" } else { "-imsu" }).stdout(Stdio::null()).stderr(Stdio::null()).spawn()
        } else {
            let what = if display { "sleep:idle" } else { "sleep" };
            Command::new("systemd-inhibit")
                .args([&format!("--what={what}"), "--who=Personal Hub", "--why=Keep awake", "--mode=block", "sleep", "infinity"])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
        };
        // senza systemd-inhibit si continua comunque con i rinnovi periodici dello screensaver
        self.child = child.ok();
        Ok(())
    }
    #[cfg(not(windows))]
    fn refresh(&mut self, _display: bool) {
        if cfg!(target_os = "linux") {
            let _ = std::process::Command::new("xdg-screensaver").arg("reset").stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status();
        }
    }
    #[cfg(not(windows))]
    fn release(&mut self) {
        if let Some(mut c) = self.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
    #[cfg(not(windows))]
    fn presence(&mut self) {
        if cfg!(target_os = "macos") {
            let _ = std::process::Command::new("caffeinate").args(["-u", "-t", "2"]).status();
        } else {
            let _ = std::process::Command::new("xdotool").args(["key", "Shift_L"]).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status();
        }
    }
    #[cfg(not(windows))]
    fn nudge_mouse(&mut self) {
        if cfg!(target_os = "linux") {
            let _ = std::process::Command::new("xdotool").args(["mousemove_relative", "--", "0", "1"]).status();
            let _ = std::process::Command::new("xdotool").args(["mousemove_relative", "--", "0", "-1"]).status();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ciclo_keep_awake() {
        let cfg = Config { mode: "minutes".into(), minutes: 5, until: String::new(), process: String::new(), start_at: None, display: true, presence: false, mouse: false, tick: 5 };
        let s = start(cfg.clone()).unwrap();
        assert_eq!(s.state, "running");
        assert!(s.ends_at.unwrap() - now_ms() > 290_000);
        assert!(start(cfg.clone()).is_err());
        let p = pause();
        assert_eq!(p.state, "paused");
        assert!(p.remaining.unwrap() >= 299);
        assert_eq!(resume().state, "running");
        assert_eq!(stop().state, "idle");
        // validazione
        let bad = Config { mode: "process".into(), process: " ".into(), ..cfg.clone() };
        assert!(start(bad).is_err());
        let sched = Config { start_at: Some("03:00".into()), ..cfg };
        let s = start(sched).unwrap();
        assert_eq!(s.state, "waiting");
        assert!(s.starts_at.unwrap() > now_ms());
        assert_eq!(stop().state, "idle");
        assert!(next_time("25:00").is_err());
    }
}

/**
 * Ponte verso il core Rust. Nell'app desktop usa i comandi Tauri; aperta in un
 * normale browser (solo sviluppo/anteprima) usa un archivio in memoria persistito
 * in localStorage, segnalato da un banner.
 */
import type { ScheduleEntry } from "../core/schedule";
import type { Collection } from "../core/types";

export interface HubError {
  code: string;
  message: string;
  data?: unknown;
}

export interface AppInfo {
  dataDir: string | null;
  suggestedDir: string;
  oneDriveDetected: boolean;
  host: string;
  version: string;
}

export interface LockInfo {
  host: string;
  heartbeat: number;
  instance: string;
}

export interface LoadResult {
  collections: Record<Collection, Record<string, unknown>[]>;
  settings: unknown | null;
  issues: { file: string; kind: string; message: string }[];
}

export interface StorageStatus {
  path: string;
  isOneDrive: boolean;
  writable: boolean;
  totalFiles: number;
  onlineOnly: number;
  pinned: boolean;
  conflictCopies: number;
  freeCheck: string;
}

export interface BackupInfo {
  name: string;
  size: number;
  createdMs: number;
}

export interface ChangeEvent {
  collection: Collection;
  id: string;
  item: Record<string, unknown> | null;
  origin: string;
}

export interface Backend {
  isDesktop: boolean;
  label: string;
  getAppInfo(): Promise<AppInfo>;
  openDataDir(path: string, force: boolean): Promise<{ opened: boolean; lockedBy: LockInfo | null }>;
  pickFolder(): Promise<string | null>;
  loadAll(): Promise<LoadResult>;
  writeItem(collection: Collection, id: string, item: unknown, expectedRev: number | null): Promise<void>;
  deleteItem(collection: Collection, id: string): Promise<void>;
  restoreItem(collection: Collection, id: string): Promise<Record<string, unknown>>;
  listTrash(): Promise<{ collection: Collection; item: Record<string, unknown> }[]>;
  purgeTrash(collection?: Collection, id?: string, olderThanDays?: number): Promise<number>;
  saveConflict(collection: Collection, id: string, item: unknown): Promise<string>;
  writeSettings(settings: unknown): Promise<void>;
  storageStatus(): Promise<StorageStatus>;
  pinOffline(): Promise<void>;
  openDataFolder(sub?: string): Promise<void>;
  addAttachment(ownerId: string): Promise<{ name: string; path: string; size: number } | null>;
  openAttachment(path: string): Promise<void>;
  removeAttachment(path: string): Promise<void>;
  /** Salva un'immagine e restituisce il riferimento da memorizzare nella nota. */
  saveImage(ownerId: string, fileName: string, dataBase64: string, mime: string): Promise<string>;
  /** URL visualizzabile per un riferimento salvato con saveImage. */
  assetUrl(ref: string): string;
  exportText(fileName: string, content: string): Promise<boolean>;
  writePreview(ownerId: string, dataBase64: string): Promise<string>;
  exportBinary(fileName: string, dataBase64: string, ext: string, label: string): Promise<boolean>;
  openUrl(url: string): Promise<void>;
  backupNow(label: string): Promise<string>;
  backupAuto(): Promise<string | null>;
  listBackups(): Promise<BackupInfo[]>;
  restoreBackup(name: string): Promise<string>;
  exportBackup(name: string): Promise<boolean>;
  setSchedule(entries: ScheduleEntry[]): Promise<void>;
  notify(title: string, body: string): Promise<void>;
  windowShow(label: string, route?: string): Promise<void>;
  windowHide(label: string): Promise<void>;
  appReady(): Promise<void>;
  setTrayStatus(tooltip: string): Promise<void>;
  quit(): Promise<void>;
  setShortcut(accel: string): Promise<void>;
  getAutostart(): Promise<boolean>;
  setAutostart(enabled: boolean): Promise<void>;
  setAlwaysOnTop(on: boolean): Promise<void>;
  startDragging(): Promise<void>;
  on<T>(event: string, cb: (payload: T) => void): Promise<() => void>;
}

export function asHubError(e: unknown): HubError {
  if (e && typeof e === "object" && "code" in e && "message" in e) return e as HubError;
  return { code: "unknown", message: e instanceof Error ? e.message : String(e) };
}

// ------------------------------------------------------------------ Tauri

async function createTauriBackend(): Promise<Backend> {
  const { invoke, convertFileSrc } = await import("@tauri-apps/api/core");
  let dataDir = "";
  const { listen } = await import("@tauri-apps/api/event");
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const win = getCurrentWindow();
  const call = <T>(cmd: string, args?: Record<string, unknown>) => invoke<T>(cmd, args);
  return {
    isDesktop: true,
    label: win.label,
    getAppInfo: async () => {
      const info = await call<AppInfo>("get_app_info");
      dataDir = info.dataDir ?? "";
      return info;
    },
    openDataDir: async (path, force) => {
      const res = await call<{ opened: boolean; lockedBy: LockInfo | null }>("open_data_dir", { path, force });
      if (res.opened) dataDir = path;
      return res;
    },
    pickFolder: () => call("pick_folder"),
    loadAll: () => call("load_all"),
    writeItem: (collection, id, item, expectedRev) => call("write_item", { collection, id, item, expectedRev }),
    deleteItem: (collection, id) => call("delete_item", { collection, id }),
    restoreItem: (collection, id) => call("restore_item", { collection, id }),
    listTrash: () => call("list_trash"),
    purgeTrash: (collection, id, olderThanDays) => call("purge_trash", { collection: collection ?? null, id: id ?? null, olderThanDays: olderThanDays ?? null }),
    saveConflict: (collection, id, item) => call("save_conflict", { collection, id, item }),
    writeSettings: (settings) => call("write_settings", { settings }),
    storageStatus: () => call("storage_status"),
    pinOffline: () => call("pin_offline"),
    openDataFolder: (sub) => call("open_data_folder", { sub: sub ?? null }),
    addAttachment: (ownerId) => call("add_attachment", { ownerId }),
    openAttachment: (path) => call("open_attachment", { path }),
    removeAttachment: (path) => call("remove_attachment", { path }),
    saveImage: (ownerId, fileName, dataBase64) => call("save_image", { ownerId, fileName, dataBase64 }),
    assetUrl: (ref) => {
      if (!ref.startsWith("attachments/") || !dataDir) return ref;
      const sep = dataDir.includes("\\") ? "\\" : "/";
      return convertFileSrc(dataDir.replace(/[\\/]+$/, "") + sep + ref.split("/").join(sep));
    },
    exportText: (fileName, content) => call("export_text", { fileName, content }),
    writePreview: (ownerId, dataBase64) => call("write_preview", { ownerId, dataBase64 }),
    exportBinary: (fileName, dataBase64, ext, label) => call("export_binary", { fileName, dataBase64, ext, label }),
    openUrl: (url) => call("open_url", { url }),
    backupNow: (label) => call("backup_now", { label }),
    backupAuto: () => call("backup_auto"),
    listBackups: () => call("list_backups"),
    restoreBackup: (name) => call("restore_backup", { name }),
    exportBackup: (name) => call("export_backup", { name }),
    setSchedule: (entries) => call("set_schedule", { entries }),
    notify: (title, body) => call("notify", { title, body }),
    windowShow: (label, route) => call("window_show", { label, route: route ?? null }),
    windowHide: (label) => call("window_hide", { label }),
    appReady: () => call("app_ready"),
    setTrayStatus: (tooltip) => call("set_tray_status", { tooltip }),
    quit: () => call("quit_app"),
    setShortcut: (accel) => call("set_shortcut", { accel }),
    getAutostart: () => call("get_autostart"),
    setAutostart: (enabled) => call("set_autostart", { enabled }),
    setAlwaysOnTop: (on) => win.setAlwaysOnTop(on),
    startDragging: () => win.startDragging(),
    on: async (event, cb) => listen(event, (e) => cb(e.payload as never)),
  };
}

// ------------------------------------------------------------------ anteprima browser

function createMemoryBackend(): Backend {
  const KEY = "personal-hub-preview";
  const label = new URLSearchParams(location.search).get("window") ?? "main";
  type Db = { dataDir: string | null; data: Record<string, Record<string, Record<string, unknown>>>; trash: { collection: Collection; item: Record<string, unknown> }[]; settings: unknown };
  const load = (): Db => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      /* archivio di anteprima illeggibile: si riparte vuoti */
    }
    return { dataDir: null, data: { tasks: {}, projects: {}, events: {}, notes: {}, inbox: {}, diagrams: {} }, trash: [], settings: null };
  };
  let db = load();
  db.data.diagrams ??= {};
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  const listeners = new Map<string, Set<(p: unknown) => void>>();
  const channel = "BroadcastChannel" in window ? new BroadcastChannel(KEY) : null;
  const emit = (event: string, payload: unknown) => {
    listeners.get(event)?.forEach((cb) => cb(payload));
    channel?.postMessage({ event, payload });
  };
  channel?.addEventListener("message", (m) => {
    db = load();
    listeners.get(m.data.event)?.forEach((cb) => cb(m.data.payload));
  });
  const unsupported = async (): Promise<never> => {
    throw { code: "unsupported", message: "Disponibile solo nell'app desktop" } satisfies HubError;
  };
  const backups: { name: string; snapshot: string; createdMs: number }[] = [];
  return {
    isDesktop: false,
    label,
    getAppInfo: async () => ({ dataDir: db.dataDir, suggestedDir: "C:\\Users\\Nicola\\OneDrive\\PersonalHub", oneDriveDetected: true, host: "ANTEPRIMA", version: "1.0.0" }),
    openDataDir: async (path) => {
      db.dataDir = path;
      save();
      return { opened: true, lockedBy: null };
    },
    pickFolder: async () => "C:\\Users\\Nicola\\OneDrive\\PersonalHub",
    loadAll: async () => {
      db = load();
      const collections = Object.fromEntries(Object.entries(db.data).map(([k, v]) => [k, Object.values(v)])) as LoadResult["collections"];
      return { collections, settings: db.settings, issues: [] };
    },
    writeItem: async (collection, id, item, expectedRev) => {
      const disk = db.data[collection][id];
      const diskRev = (disk?.rev as number) ?? null;
      if (disk ? diskRev !== expectedRev : expectedRev !== null && expectedRev > 0) {
        throw { code: "conflict", message: "L'elemento è stato modificato altrove", data: disk } satisfies HubError;
      }
      db.data[collection][id] = item as Record<string, unknown>;
      save();
      emit("hub://changed", { collection, id, item, origin: label });
    },
    deleteItem: async (collection, id) => {
      const item = db.data[collection][id];
      if (item) db.trash.push({ collection, item: { ...item, deletedAt: new Date().toISOString().slice(0, 19) } });
      delete db.data[collection][id];
      save();
      emit("hub://changed", { collection, id, item: null, origin: label });
    },
    restoreItem: async (collection, id) => {
      const i = db.trash.findIndex((t) => t.collection === collection && t.item.id === id);
      const { deletedAt: _d, ...item } = db.trash[i].item;
      void _d;
      item.rev = ((item.rev as number) ?? 0) + 1;
      db.trash.splice(i, 1);
      db.data[collection][id] = item;
      save();
      emit("hub://changed", { collection, id, item, origin: "trash" });
      return item;
    },
    listTrash: async () => db.trash,
    purgeTrash: async (collection, id) => {
      const before = db.trash.length;
      db.trash = collection && id ? db.trash.filter((t) => !(t.collection === collection && t.item.id === id)) : [];
      save();
      return before - db.trash.length;
    },
    saveConflict: async () => "conflicts/anteprima.json",
    writeSettings: async (settings) => {
      db.settings = settings;
      save();
      emit("hub://settings", { settings, origin: label });
    },
    storageStatus: async () => ({ path: db.dataDir ?? "", isOneDrive: true, writable: true, totalFiles: Object.values(db.data).reduce((s, c) => s + Object.keys(c).length, 0), onlineOnly: 0, pinned: false, conflictCopies: 0, freeCheck: "" }),
    pinOffline: unsupported,
    openDataFolder: unsupported,
    addAttachment: unsupported,
    openAttachment: unsupported,
    removeAttachment: async () => {},
    saveImage: async (_o, _f, data, mime) => `data:${mime};base64,${data}`,
    assetUrl: (ref) => (ref.startsWith("attachments/") ? (JSON.parse(localStorage.getItem(KEY + "-files") ?? "{}")[ref] ?? "") : ref),
    writePreview: async (ownerId, data) => {
      const files = JSON.parse(localStorage.getItem(KEY + "-files") ?? "{}");
      const rel = `attachments/${ownerId}/preview.svg`;
      files[rel] = `data:image/svg+xml;base64,${data}`;
      localStorage.setItem(KEY + "-files", JSON.stringify(files));
      return rel;
    },
    exportBinary: async (fileName, data, ext) => {
      const a = document.createElement("a");
      a.href = `data:application/octet-stream;base64,${data}`;
      a.download = fileName.endsWith("." + ext) ? fileName : `${fileName}.${ext}`;
      a.click();
      return true;
    },
    exportText: async (fileName, content) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([content], { type: "text/markdown" }));
      a.download = fileName;
      a.click();
      return true;
    },
    openUrl: async (url) => {
      window.open(url, "_blank", "noopener");
    },
    backupNow: async (l) => {
      const name = `backup-${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 15)}-${l}.zip`;
      backups.unshift({ name, snapshot: JSON.stringify(db), createdMs: Date.now() });
      return name;
    },
    backupAuto: async () => null,
    listBackups: async () => backups.map((b) => ({ name: b.name, size: b.snapshot.length, createdMs: b.createdMs })),
    restoreBackup: async (name) => {
      const b = backups.find((x) => x.name === name);
      if (b) {
        db = JSON.parse(b.snapshot);
        save();
        emit("hub://reloaded", null);
      }
      return name;
    },
    exportBackup: unsupported,
    setSchedule: async () => {},
    notify: async (title, body) => console.info("[notifica]", title, body),
    windowShow: async () => {},
    windowHide: async () => {},
    appReady: async () => {},
    setTrayStatus: async () => {},
    quit: async () => {},
    setShortcut: async () => {},
    getAutostart: async () => false,
    setAutostart: unsupported,
    setAlwaysOnTop: async () => {},
    startDragging: async () => {},
    on: async (event, cb) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb as (p: unknown) => void);
      return () => listeners.get(event)?.delete(cb as (p: unknown) => void);
    },
  };
}

let instance: Backend | null = null;

export async function initBackend(): Promise<Backend> {
  if (instance) return instance;
  const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  instance = isTauri ? await createTauriBackend() : createMemoryBackend();
  return instance;
}

export function backend(): Backend {
  if (!instance) throw new Error("Backend non inizializzato");
  return instance;
}

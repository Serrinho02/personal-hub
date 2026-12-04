import { blankSubnet, type IpSubnet } from "../core/ipam";
import { blankDevice, setDeviceKinds, type Device } from "../core/devices";
/**
 * Store dei dati: caricato all'avvio dalla cartella, aggiornato in modo ottimistico
 * e sincronizzato tra le finestre tramite gli eventi del core.
 */
import { create } from "zustand";
import { addDaysISO, datePart, diffDays, hasTime, nowLocal, todayISO } from "../core/dates";
import { newId } from "../core/ids";
import { blankDiagram, blankEvent, blankNote, blankProject, blankTask, defaultSettings, NORMALIZERS, normalizeSettings } from "../core/model";
import { nextOccurrence } from "../core/recurrence";
import type { Collection, CollectionMap, Diagram, HubEvent, InboxItem, Note, Project, Settings, Task } from "../core/types";
import { asHubError, backend, type AppInfo, type ChangeEvent, type LockInfo, type VaultStatus } from "../lib/backend";
import { toast } from "./ui";

type Maps = { [K in Collection]: Record<string, CollectionMap[K]> };

export interface HubState extends Maps {
  status: "booting" | "setup" | "locked" | "sealed" | "ready" | "error";
  /** stato della cifratura della cartella aperta */
  vault: VaultStatus | null;
  info: AppInfo | null;
  lockedBy: LockInfo | null;
  lockTaken: LockInfo | null;
  pendingDir: string | null;
  error: string | null;
  settings: Settings;
  issues: { file: string; kind: string; message: string }[];
  loadedAt: number;

  boot(): Promise<void>;
  openDir(path: string, force?: boolean): Promise<boolean>;
  reload(): Promise<void>;
  refreshVault(): Promise<void>;
  lockVault(): Promise<void>;
  /** svuota i dati in memoria quando la cartella viene bloccata */
  seal(): void;
  applyChange(e: ChangeEvent): void;

  save<K extends Collection>(collection: K, item: CollectionMap[K]): Promise<CollectionMap[K] | null>;
  remove(collection: Collection, id: string, label?: string): Promise<void>;
  /** elimina più elementi insieme, con un solo avviso «Annulla» che li ripristina tutti */
  removeMany(collection: Collection, ids: string[], label: string): Promise<number>;

  addTask(partial: Partial<Task>): Promise<Task | null>;
  updateTask(id: string, patch: Partial<Task>): Promise<void>;
  completeTask(id: string): Promise<void>;
  reopenTask(id: string): Promise<void>;
  snoozeTask(id: string, due: string): Promise<void>;
  deleteTask(id: string): Promise<void>;

  addProject(partial: Partial<Project>): Promise<Project | null>;
  updateProject(id: string, patch: Partial<Project>): Promise<void>;
  addEvent(partial: Partial<HubEvent>): Promise<HubEvent | null>;
  updateEvent(id: string, patch: Partial<HubEvent>): Promise<void>;
  addNote(partial: Partial<Note>): Promise<Note | null>;
  updateNote(id: string, patch: Partial<Note>): Promise<void>;
  addInbox(text: string, source: InboxItem["source"]): Promise<InboxItem | null>;
  addDiagram(partial: Partial<Diagram>): Promise<Diagram | null>;
  updateDiagram(id: string, patch: Partial<Diagram>): Promise<void>;
  addDevice(partial: Partial<Device>): Promise<Device | null>;
  updateDevice(id: string, patch: Partial<Device>): Promise<void>;
  addSubnet(partial: Partial<IpSubnet>): Promise<IpSubnet | null>;
  updateSubnet(id: string, patch: Partial<IpSubnet>): Promise<void>;

  updateSettings(patch: Partial<Settings>): Promise<void>;
}

const empty = (): Maps => ({ tasks: {}, projects: {}, events: {}, notes: {}, inbox: {}, diagrams: {}, devices: {}, subnets: {} });

function toMaps(collections: Record<string, Record<string, unknown>[]>): Maps {
  const maps = empty();
  for (const c of Object.keys(maps) as Collection[]) {
    for (const raw of collections[c] ?? []) {
      const item = NORMALIZERS[c](raw) as { id: string };
      (maps[c] as Record<string, unknown>)[item.id] = item;
    }
  }
  return maps;
}

export const useHub = create<HubState>((set, get) => ({
  ...empty(),
  status: "booting",
  vault: null,
  info: null,
  lockedBy: null,
  lockTaken: null,
  pendingDir: null,
  error: null,
  settings: defaultSettings(),
  issues: [],
  loadedAt: 0,

  async boot() {
    try {
      const info = await backend().getAppInfo();
      set({ info });
      if (!info.dataDir) {
        set({ status: "setup" });
        return;
      }
      // Le finestre secondarie non prendono il lock: lo gestisce la principale
      if (backend().label !== "main") {
        await get().reload();
        return;
      }
      await get().openDir(info.dataDir);
    } catch (e) {
      const err = asHubError(e);
      if (err.code === "no_root") {
        // finestra secondaria aperta prima della principale: attende l'evento di caricamento
        set({ status: "booting" });
        return;
      }
      set({ status: "error", error: err.message });
    }
  },

  async openDir(path, force = false) {
    try {
      const res = await backend().openDataDir(path, force);
      if (!res.opened) {
        set({ status: "locked", lockedBy: res.lockedBy, pendingDir: path });
        return false;
      }
      set({ lockedBy: null, pendingDir: null, info: { ...(get().info as AppInfo), dataDir: path } });
      await get().refreshVault();
      if (res.sealed) {
        get().seal();
        return true;
      }
      await get().reload();
      return true;
    } catch (e) {
      const err = asHubError(e);
      set({ status: get().status === "ready" ? "ready" : "setup", error: err.message });
      toast("error", `Impossibile aprire la cartella: ${err.message}`);
      return false;
    }
  },

  async reload() {
    let res;
    try {
      res = await backend().loadAll();
    } catch (e) {
      if (asHubError(e).code === "sealed") {
        get().seal();
        return;
      }
      throw e;
    }
    const maps = toMaps(res.collections);
    const settings = res.settings ? normalizeSettings(res.settings) : defaultSettings();
    set({ ...maps, settings, issues: res.issues, status: "ready", error: null, loadedAt: Date.now() });
    if (backend().label === "main") {
      if (!res.settings) await backend().writeSettings(settings).catch(() => {});
      await get().refreshVault();
      await migrateInbox();
    }
  },

  async refreshVault() {
    try {
      set({ vault: await backend().vaultStatus() });
    } catch {
      set({ vault: null });
    }
  },

  async lockVault() {
    await backend().vaultLock();
    get().seal();
  },

  seal() {
    set({ ...empty(), status: "sealed", issues: [] });
  },

  applyChange(e) {
    if (e.origin === backend().label) return;
    const c = e.collection;
    const current = get()[c] as Record<string, { rev: number }>;
    if (!e.item) {
      if (!current[e.id]) return;
      const next = { ...current };
      delete next[e.id];
      set({ [c]: next } as Partial<HubState>);
      return;
    }
    const item = NORMALIZERS[c](e.item) as { id: string; rev: number };
    if (current[e.id] && current[e.id].rev > item.rev) return;
    set({ [c]: { ...current, [e.id]: item } } as Partial<HubState>);
  },

  async save(collection, next) {
    const map = get()[collection] as Record<string, CollectionMap[typeof collection]>;
    const prev = map[next.id];
    const expected = prev ? prev.rev : null;
    const item = { ...next, rev: (prev?.rev ?? 0) + 1, updatedAt: nowLocal() };
    set({ [collection]: { ...map, [item.id]: item } } as Partial<HubState>);
    try {
      await backend().writeItem(collection, item.id, item, expected);
      return item;
    } catch (e) {
      const err = asHubError(e);
      const current = { ...(get()[collection] as Record<string, unknown>) };
      if (err.code === "conflict" && err.data) {
        await backend().saveConflict(collection, item.id, item).catch(() => {});
        current[item.id] = NORMALIZERS[collection](err.data as Record<string, unknown>);
        set({ [collection]: current } as Partial<HubState>);
        toast("warning", "L'elemento era stato modificato altrove: tenuta la versione su disco, la tua è salvata nella cartella conflicts.");
      } else if (err.code === "gone") {
        delete current[item.id];
        set({ [collection]: current } as Partial<HubState>);
        toast("warning", "L'elemento era stato eliminato altrove.");
      } else {
        if (prev) current[item.id] = prev;
        else delete current[item.id];
        set({ [collection]: current } as Partial<HubState>);
        toast("error", `Salvataggio non riuscito: ${err.message}`);
      }
      return null;
    }
  },

  async remove(collection, id, label) {
    const map = { ...(get()[collection] as Record<string, unknown>) };
    const prev = map[id];
    delete map[id];
    set({ [collection]: map } as Partial<HubState>);
    try {
      await backend().deleteItem(collection, id);
      if (label) {
        toast("info", `${label} spostato nel cestino`, {
          label: "Annulla",
          run: async () => {
            const item = await backend().restoreItem(collection, id);
            const m = { ...(get()[collection] as Record<string, unknown>) };
            m[id] = NORMALIZERS[collection](item);
            set({ [collection]: m } as Partial<HubState>);
          },
        });
      }
    } catch (e) {
      const m = { ...(get()[collection] as Record<string, unknown>) };
      m[id] = prev;
      set({ [collection]: m } as Partial<HubState>);
      toast("error", `Eliminazione non riuscita: ${asHubError(e).message}`);
    }
  },

  async removeMany(collection, ids, label) {
    const done: string[] = [];
    for (const id of ids) {
      if (!(get()[collection] as Record<string, unknown>)[id]) continue;
      await get().remove(collection, id);
      if (!(get()[collection] as Record<string, unknown>)[id]) done.push(id);
    }
    if (done.length)
      toast("info", `${label} spostati nel cestino`, {
        label: "Annulla",
        run: async () => {
          const m = { ...(get()[collection] as Record<string, unknown>) };
          for (const id of done) {
            try {
              m[id] = NORMALIZERS[collection](await backend().restoreItem(collection, id));
            } catch {
              /* già ripristinato o rimosso dal cestino */
            }
          }
          set({ [collection]: m } as Partial<HubState>);
        },
      });
    return done.length;
  },

  // ------------------------------------------------------------ attività

  async addTask(partial) {
    const order = Date.now();
    return get().save("tasks", blankTask({ order, ...partial }));
  },

  async updateTask(id, patch) {
    const t = get().tasks[id];
    if (!t) return;
    await get().save("tasks", { ...t, ...patch });
  },

  async completeTask(id) {
    const t = get().tasks[id];
    if (!t) return;
    const now = nowLocal();
    let spawned: Task | null = null;
    if (t.recurrence && t.due) {
      const today = todayISO();
      const nextDay = nextOccurrence(t.recurrence, datePart(t.due), today);
      const shift = diffDays(nextDay, datePart(t.due));
      const shiftDT = (s?: string) => (s ? addDaysISO(datePart(s), shift) + s.slice(10) : undefined);
      spawned = await get().save(
        "tasks",
        blankTask({
          ...t,
          id: newId(),
          rev: 0,
          createdAt: now,
          seriesId: t.seriesId ?? t.id,
          status: "todo",
          due: hasTime(t.due) ? `${nextDay}${t.due.slice(10)}` : nextDay,
          start: t.start ? addDaysISO(t.start, shift) : undefined,
          plannedStart: shiftDT(t.plannedStart),
          plannedEnd: shiftDT(t.plannedEnd),
          checklist: t.checklist.map((c) => ({ ...c, id: newId(), done: false })),
          reminders: t.reminders.filter((r) => r.offsetMin !== undefined).map((r) => ({ ...r, id: newId(), firedAt: undefined })),
          attachments: t.attachments.filter((a) => a.kind === "link"),
          completedAt: undefined,
          snoozeCount: 0,
        }),
      );
    }
    const done = await get().save("tasks", { ...t, status: "done", completedAt: now });
    if (!done) return;
    toast("success", spawned ? `Completata · prossima: ${spawned.due!.slice(0, 10).split("-").reverse().join("/")}` : "Attività completata", {
      label: "Annulla",
      run: async () => {
        const cur = get().tasks[id];
        if (cur) await get().save("tasks", { ...cur, status: t.status, completedAt: undefined });
        if (spawned) await get().remove("tasks", spawned.id);
      },
    });
  },

  async reopenTask(id) {
    const t = get().tasks[id];
    if (t) await get().save("tasks", { ...t, status: "todo", completedAt: undefined });
  },

  async snoozeTask(id, due) {
    const t = get().tasks[id];
    if (!t) return;
    const patch: Partial<Task> = { due, snoozeCount: t.snoozeCount + 1 };
    if (t.plannedStart && datePart(t.plannedStart) !== datePart(due)) {
      patch.plannedStart = undefined;
      patch.plannedEnd = undefined;
    }
    patch.reminders = t.reminders.map((r) => (r.offsetMin !== undefined ? { ...r, firedAt: undefined } : r));
    await get().save("tasks", { ...t, ...patch });
  },

  async deleteTask(id) {
    const t = get().tasks[id];
    if (!t) return;
    const children = Object.values(get().tasks).filter((c) => c.parentId === id);
    for (const c of children) await get().remove("tasks", c.id);
    await get().remove("tasks", id, children.length ? `Attività (con ${children.length} sotto-attività)` : "Attività");
  },

  // ------------------------------------------------------------ altri elementi

  async addProject(partial) {
    return get().save("projects", blankProject(partial));
  },
  async updateProject(id, patch) {
    const p = get().projects[id];
    if (p) await get().save("projects", { ...p, ...patch });
  },
  async addEvent(partial) {
    return get().save("events", blankEvent(partial));
  },
  async updateEvent(id, patch) {
    const e = get().events[id];
    if (e) await get().save("events", { ...e, ...patch });
  },
  async addNote(partial) {
    return get().save("notes", blankNote(partial));
  },
  async updateNote(id, patch) {
    const n = get().notes[id];
    if (n) await get().save("notes", { ...n, ...patch });
  },
  async addInbox(text, source) {
    const now = nowLocal();
    return get().save("inbox", { id: newId(), rev: 0, createdAt: now, updatedAt: now, text, source });
  },

  async addDiagram(partial) {
    return get().save("diagrams", blankDiagram(partial));
  },
  async addDevice(partial) {
    return get().save("devices", blankDevice(partial));
  },

  async updateDevice(id, patch) {
    const d = get().devices[id];
    if (d) await get().save("devices", { ...d, ...patch });
  },

  async addSubnet(partial) {
    return get().save("subnets", blankSubnet(partial));
  },

  async updateSubnet(id, patch) {
    const x = get().subnets[id];
    if (x) await get().save("subnets", { ...x, ...patch });
  },

  async updateDiagram(id, patch) {
    const d = get().diagrams[id];
    if (d) await get().save("diagrams", { ...d, ...patch });
  },

  async updateSettings(patch) {
    const prev = get().settings;
    const next = { ...prev, ...patch };
    set({ settings: next });
    try {
      await backend().writeSettings(next);
    } catch (e) {
      set({ settings: prev });
      toast("error", `Impostazioni non salvate: ${asHubError(e).message}`);
    }
  },
}));

/** Liste memorizzate: evitano di ricreare array a ogni render. */
const cache = new WeakMap<object, unknown[]>();
export function list<T>(map: Record<string, T>): T[] {
  let v = cache.get(map) as T[] | undefined;
  if (!v) {
    v = Object.values(map);
    cache.set(map, v);
  }
  return v;
}

export function useTasks(): Task[] {
  return list(useHub((s) => s.tasks));
}
export function useProjects(): Project[] {
  return list(useHub((s) => s.projects));
}
export function useEvents(): HubEvent[] {
  return list(useHub((s) => s.events));
}

/** L'Inbox non esiste più: gli elementi rimasti diventano attività senza data. */
async function migrateInbox() {
  const st = useHub.getState();
  const items = Object.values(st.inbox);
  if (!items.length) return;
  for (const i of items) {
    const [first, ...rest] = i.text.split("\n");
    const t = await st.addTask({ title: first.trim() || "Senza titolo", notes: rest.join("\n").trim() });
    if (t) await backend().deleteItem("inbox", i.id).catch(() => {});
  }
  useHub.setState({ inbox: {} });
}

// le categorie dei dispositivi vivono nelle impostazioni: il modulo dei dispositivi le legge da qui
setDeviceKinds(useHub.getState().settings.deviceKinds);
useHub.subscribe((st, prev) => {
  if (st.settings.deviceKinds !== prev.settings.deviceKinds) setDeviceKinds(st.settings.deviceKinds);
});

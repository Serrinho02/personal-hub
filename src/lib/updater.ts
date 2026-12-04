/**
 * Aggiornamento automatico dell'app (solo versione desktop): controlla le release su GitHub,
 * scarica il pacchetto firmato, lo installa e riavvia.
 */
import { create } from "zustand";
import { backend } from "./backend";

export type UpdatePhase = "idle" | "checking" | "available" | "none" | "downloading" | "installing" | "error" | "unsupported";

interface UpdateInfo {
  version: string;
  date?: string;
  notes?: string;
}

interface UpdaterState {
  phase: UpdatePhase;
  current?: string;
  update?: UpdateInfo;
  progress: number; // 0..1
  error?: string;
  lastCheck?: string;
  dismissed?: string; // versione rimandata con «Più tardi»
  check(manual?: boolean): Promise<void>;
  install(): Promise<void>;
  dismiss(): void;
}

type PendingUpdate = { version: string; date?: string; body?: string; downloadAndInstall(cb?: (e: { event: string; data?: { contentLength?: number; chunkLength?: number } }) => void): Promise<void> };
let pending: PendingUpdate | null = null;

const AUTO_KEY = "ph-auto-update";
export const autoUpdateEnabled = () => {
  try {
    return localStorage.getItem(AUTO_KEY) !== "0";
  } catch {
    return true;
  }
};
export const setAutoUpdate = (on: boolean) => {
  try {
    localStorage.setItem(AUTO_KEY, on ? "1" : "0");
  } catch {
    /* preferenza solo locale */
  }
};

/** Messaggio comprensibile per gli errori più comuni del controllo. */
function explain(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (/OWNER\/REPO|404|Not Found|valid release JSON/i.test(m)) return "Non riesco a leggere le versioni pubblicate: sei offline, oppure su GitHub non c'è ancora una Release (o questa copia non è stata installata da una Release)";
  if (/signature|verify/i.test(m)) return "Firma dell'aggiornamento non valida: aggiornamento rifiutato";
  if (/network|dns|connect|timed out|offline|error sending request/i.test(m)) return "Server degli aggiornamenti non raggiungibile (sei offline?)";
  return m.length > 160 ? m.slice(0, 160) + "…" : m;
}

export const useUpdater = create<UpdaterState>((set, get) => ({
  phase: "idle",
  progress: 0,
  async check(manual = false) {
    if (!backend().isDesktop) return set({ phase: "unsupported" });
    if (get().phase === "checking" || get().phase === "downloading" || get().phase === "installing") return;
    set({ phase: "checking", error: undefined });
    const { getVersion } = await import("@tauri-apps/api/app");
    const current = await getVersion().catch(() => undefined);
    set({ current });
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const u = (await check({ timeout: 20000 })) as unknown as PendingUpdate | null;
      pending = u;
      const now = new Date().toISOString();
      if (u) set({ phase: "available", current, update: { version: u.version, date: u.date, notes: u.body }, lastCheck: now, dismissed: manual ? undefined : get().dismissed });
      else set({ phase: "none", current, update: undefined, lastCheck: now });
    } catch (e) {
      set({ phase: manual ? "error" : "idle", error: explain(e), lastCheck: new Date().toISOString() });
    }
  },
  async install() {
    if (!pending) return;
    let total = 0;
    let got = 0;
    set({ phase: "downloading", progress: 0, error: undefined });
    try {
      await pending.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data?.contentLength ?? 0;
        else if (ev.event === "Progress") {
          got += ev.data?.chunkLength ?? 0;
          set({ progress: total ? Math.min(1, got / total) : 0 });
        } else if (ev.event === "Finished") set({ phase: "installing", progress: 1 });
      });
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch (e) {
      set({ phase: "error", error: explain(e) });
    }
  },
  dismiss() {
    set({ dismissed: get().update?.version });
  },
}));

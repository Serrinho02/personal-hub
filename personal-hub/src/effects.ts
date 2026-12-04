/** Effetti condivisi tra le finestre: tema, eventi del core, notifiche (solo finestra principale). */
import { useEffect } from "react";
import { nowLocal, todayISO } from "./core/dates";
import { buildSchedule, missedReminders } from "./core/schedule";
import { isOverdue } from "./core/selectors";
import { asHubError, backend, type ChangeEvent, type LockInfo } from "./lib/backend";
import { list, useHub } from "./store/hub";
import { toast, useUi } from "./store/ui";
import type { Settings } from "./core/types";
import { normalizeSettings } from "./core/model";

export function useTheme() {
  const theme = useHub((s) => s.settings.theme);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", theme === "dark" || (theme === "system" && mq.matches));
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
}

/** Sottoscrive gli eventi del core e ricarica i file modificati dall'esterno al ritorno in primo piano. */
export function useBackendEvents() {
  useEffect(() => {
    const unsubs: Promise<() => void>[] = [];
    const b = backend();
    unsubs.push(b.on<ChangeEvent>("hub://changed", (e) => useHub.getState().applyChange(e)));
    unsubs.push(
      b.on<{ settings: Settings; origin: string }>("hub://settings", (e) => {
        if (e.origin !== b.label) useHub.setState({ settings: normalizeSettings(e.settings) });
      }),
    );
    unsubs.push(b.on("hub://reloaded", () => useHub.getState().reload().catch(() => {})));
    unsubs.push(b.on<LockInfo>("hub://lock-taken", (lock) => useHub.setState({ lockTaken: lock })));
    unsubs.push(b.on("hub://sealed", () => useHub.getState().seal()));
    unsubs.push(b.on("hub://vault", () => useHub.getState().refreshVault()));
    let last = Date.now();
    const onFocus = () => {
      if (Date.now() - last < 20_000 || useHub.getState().status !== "ready") return;
      last = Date.now();
      useHub.getState().reload().catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      unsubs.forEach((p) => p.then((u) => u()));
    };
  }, []);
}

/** Solo finestra principale: calendario delle notifiche, tray, backup automatici, briefing. */
export function useMainEffects() {
  const status = useHub((s) => s.status);
  const tasks = useHub((s) => s.tasks);
  const settings = useHub((s) => s.settings);

  // Ricalcolo delle notifiche (debounce) e del tooltip della tray
  useEffect(() => {
    if (status !== "ready") return;
    const run = () => {
      const now = new Date();
      const t = list(useHub.getState().tasks);
      // niente briefing né riepilogo settimanale: restano solo i promemoria delle attività
      const st = useHub.getState().settings;
      const entries = buildSchedule(t, [], { ...st, notifications: { ...st.notifications, briefingEnabled: false, weeklySummary: false } }, now);
      backend().setSchedule(entries).catch(() => {});
      const overdue = t.filter((x) => isOverdue(x, now)).length;
      const today = t.filter((x) => x.status !== "done" && x.status !== "cancelled" && x.due?.slice(0, 10) === todayISO(now)).length;
      backend()
        .setTrayStatus(`Personal Hub — ${overdue ? `${overdue} in ritardo · ` : ""}${today} in scadenza oggi`)
        .catch(() => {});
    };
    const h = setTimeout(run, 800);
    const i = setInterval(run, 5 * 60_000);
    return () => {
      clearTimeout(h);
      clearInterval(i);
    };
  }, [status, tasks, settings]);

  // Avvio: promemoria persi, backup automatico, pulizia cestino, briefing
  useEffect(() => {
    if (status !== "ready") return;
    const b = backend();
    const s = useHub.getState();
    const missed = missedReminders(list(s.tasks), s.settings);
    (async () => {
      for (const m of missed) {
        await b.notify(`Promemoria perso: ${m.task.title}`, `Era previsto alle ${String(m.at.getHours()).padStart(2, "0")}:${String(m.at.getMinutes()).padStart(2, "0")}`).catch(() => {});
        const t = useHub.getState().tasks[m.task.id];
        if (t) await useHub.getState().updateTask(t.id, { reminders: t.reminders.map((r) => (r.id === m.reminderId ? { ...r, firedAt: nowLocal() } : r)) });
      }
    })();
    const backup = () => b.backupAuto().catch((e) => toast("warning", `Backup automatico non riuscito: ${asHubError(e).message}`));
    backup();
    b.purgeTrash(undefined, undefined, 30).catch(() => {});
    const i = setInterval(backup, 60 * 60_000);
    return () => clearInterval(i);
  }, [status]);

  // Notifiche scattate: segna i promemoria espliciti come inviati; il briefing apre la finestra
  useEffect(() => {
    const p = backend().on<{ key: string }>("hub://reminder-fired", async ({ key }) => {
      const [kind, id, remId] = key.split(":");
      if (kind === "rem") {
        const t = useHub.getState().tasks[id];
        if (t) await useHub.getState().updateTask(id, { reminders: t.reminders.map((r) => (r.id === remId ? { ...r, firedAt: nowLocal() } : r)) });
      }
    });
    const nav = backend().on<string>("hub://navigate", (route) => {
      const [page, id] = route.split(":");
      if (page === "task") useUi.getState().openEditor({ collection: "tasks", id });
      else if (["tasks", "notes", "diagrams", "diagram", "network", "projects", "project", "trash", "settings"].includes(page)) useUi.getState().navigate({ page: page as never, id: id || undefined });
      else useUi.getState().navigate({ page: "tasks" });
    });
    return () => {
      p.then((u) => u());
      nav.then((u) => u());
    };
  }, []);

  // Scorciatoia globale dalle impostazioni
  useEffect(() => {
    if (status !== "ready" || !backend().isDesktop) return;
    if (settings.shortcut !== "Ctrl+Alt+Space") backend().setShortcut(settings.shortcut).catch((e) => toast("warning", asHubError(e).message));
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Indicizza in sottofondo PDF ed email già presenti (testo per la ricerca), uno alla volta.
 * Gli elementi nuovi vengono indicizzati già all'importazione.
 */
export function useFulltextIndexer() {
  const notes = useHub((s) => s.notes);
  const status = useHub((s) => s.status);
  useEffect(() => {
    if (status !== "ready") return;
    const todo = list(notes).filter((n) => (n.kind === "pdf" || n.kind === "email") && n.file && n.fulltext === undefined && !tried.has(n.id));
    if (!todo.length || running) return;
    running = true;
    const n = todo[0];
    tried.add(n.id);
    const t = window.setTimeout(async () => {
      try {
        const { readAttachment } = await import("./lib/files");
        const { fileFulltext } = await import("./lib/textExtract");
        const text = await fileFulltext(n.kind as "pdf" | "email", await readAttachment(n.file!.target), n.file!.name);
        if (useHub.getState().notes[n.id]) await useHub.getState().updateNote(n.id, { fulltext: text });
      } catch (e) {
        // file illeggibile: si segna come indicizzato (vuoto) per non riprovare ogni volta; se i dati sono bloccati si riprova dopo
        if (!/bloccat/i.test(asHubError(e).message) && useHub.getState().notes[n.id]) await useHub.getState().updateNote(n.id, { fulltext: "" }).catch(() => {});
        else tried.delete(n.id);
      } finally {
        running = false;
        // ridisegna per passare al successivo
        useHub.setState({});
      }
    }, 1500);
    return () => {
      window.clearTimeout(t);
      if (running) {
        running = false;
        tried.delete(n.id);
      }
    };
  }, [notes, status]);
}
const tried = new Set<string>();
let running = false;

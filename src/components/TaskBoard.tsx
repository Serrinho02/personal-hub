import clsx from "clsx";
import { ChevronLeft, ChevronRight, Flag, FolderX, Plus } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { addDaysISO, datePart, todayISO } from "../core/dates";
import { projectPath, projectTree } from "../core/projectTree";
import { PRIORITY_LABEL } from "../core/selectors";
import type { Priority, Task } from "../core/types";
import { useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { groupTasks } from "../pages/Tasks";
import { TaskMeta } from "./TaskRow";
import { PRIORITY_COLORS, TaskCheck } from "./ui";

export type BoardBy = "due" | "project" | "priority";

interface Column {
  key: string;
  title: string;
  /** colore della testata */
  color: string;
  tasks: Task[];
  /** modifiche da applicare a un'attività trascinata qui (null: non si può lasciare qui) */
  drop: ((t: Task) => Partial<Task> | null) | null;
  /** valori per una nuova attività creata in questa colonna */
  defaults: Partial<Task>;
  hint?: string;
  sub?: string;
}

const DRAG = "application/x-ph-task";
/** larghezza minima e massima di una colonna, spazio tra le colonne, spazio per le frecce */
const COL_MIN = 280;
const COL_MAX = 330;
const GAP = 14;
const ARROWS = 56;
const byDue = (a: Task, b: Task) => (a.due ?? "9").localeCompare(b.due ?? "9") || b.priority - a.priority || a.createdAt.localeCompare(b.createdAt);
const withDay = (t: Task, day: string) => day + (t.due && t.due.length > 10 ? t.due.slice(10) : "");

function useColumns(tasks: Task[], by: BoardBy, now: Date, selectedProjects: string[]): Column[] {
  const projects = useHub((s) => s.projects);
  return useMemo(() => {
    const today = todayISO(now);
    if (by === "due") {
      const groups = new Map(groupTasks(tasks, now).map((g) => [g.key, g.tasks]));
      const inRange = (t: Task, from: string, to?: string) => !!t.due && datePart(t.due) >= from && (!to || datePart(t.due) <= to);
      const cols: Column[] = [
        { key: "overdue", title: "In ritardo", color: "var(--danger)", tasks: groups.get("overdue") ?? [], drop: null, defaults: {}, hint: "Trascina le attività nelle altre colonne per ripianificarle" },
        { key: "today", title: "Oggi", color: "var(--accent)", tasks: groups.get("today") ?? [], drop: (t) => ({ due: withDay(t, today) }), defaults: { due: today } },
        { key: "tomorrow", title: "Domani", color: "#0ea5e9", tasks: groups.get("tomorrow") ?? [], drop: (t) => ({ due: withDay(t, addDaysISO(today, 1)) }), defaults: { due: addDaysISO(today, 1) } },
        { key: "week", title: "Prossimi 7 giorni", color: "#14b8a6", tasks: groups.get("week") ?? [], drop: (t) => (inRange(t, addDaysISO(today, 2), addDaysISO(today, 7)) ? null : { due: withDay(t, addDaysISO(today, 2)) }), defaults: { due: addDaysISO(today, 2) }, sub: "Trascinata qui: fra 2 giorni" },
        { key: "later", title: "Più avanti", color: "#8b5cf6", tasks: groups.get("later") ?? [], drop: (t) => (inRange(t, addDaysISO(today, 8)) ? null : { due: withDay(t, addDaysISO(today, 14)) }), defaults: { due: addDaysISO(today, 14) }, sub: "Trascinata qui: fra 2 settimane" },
        { key: "nodate", title: "Senza scadenza", color: "var(--faint)", tasks: groups.get("nodate") ?? [], drop: (t) => (t.due ? { due: undefined } : null), defaults: {} },
      ];
      return cols.filter((c) => c.key !== "overdue" || c.tasks.length);
    }
    if (by === "priority") {
      return ([4, 3, 2, 1, 0] as Priority[]).map((p) => ({
        key: `p${p}`,
        title: p ? PRIORITY_LABEL[p] : "Nessuna priorità",
        color: p ? PRIORITY_COLORS[p] : "var(--faint)",
        tasks: tasks.filter((t) => t.priority === p).sort(byDue),
        drop: (t: Task) => (t.priority === p ? null : { priority: p }),
        defaults: { priority: p },
      }));
    }
    const cols: Column[] = projectTree(projects, (p) => tasks.some((t) => t.projectId === p.id) || selectedProjects.includes(p.id))
      .filter(({ project: p }) => p.status !== "archived" || tasks.some((t) => t.projectId === p.id))
      .map(({ project: p, depth }) => ({
        key: p.id,
        title: p.name,
        sub: depth > 0 ? projectPath(p, projects).split(" / ").slice(0, -1).join(" / ") : undefined,
        color: p.color,
        tasks: tasks.filter((t) => t.projectId === p.id).sort(byDue),
        drop: (t: Task) => (t.projectId === p.id ? null : { projectId: p.id, milestoneId: undefined }),
        defaults: { projectId: p.id },
      }));
    const none = tasks.filter((t) => !t.projectId || !projects[t.projectId]).sort(byDue);
    if (none.length || !cols.length) cols.push({ key: "none", title: "Senza progetto", color: "var(--faint)", tasks: none, drop: (t) => (t.projectId ? { projectId: undefined, milestoneId: undefined } : null), defaults: {} });
    return cols;
  }, [tasks, by, now, projects, selectedProjects]);
}

/** Vista a bacheca: colonne per scadenza, progetto o priorità; si ripianifica trascinando le schede. */
export function TaskBoard({ tasks, by, now, selectedProjects }: { tasks: Task[]; by: BoardBy; now: Date; selectedProjects: string[] }) {
  const cols = useColumns(tasks, by, now, selectedProjects);
  const updateTask = useHub((s) => s.updateTask);
  const snoozeTask = useHub((s) => s.snoozeTask);
  const [dragId, setDragIdState] = useState<string | null>(null);
  // Chromium annulla il trascinamento se il DOM cambia durante dragstart: lo stato si aggiorna subito dopo
  const dragRef = useRef<string | null>(null);
  const setDragId = (id: string | null) => {
    dragRef.current = id;
    if (id) window.setTimeout(() => dragRef.current === id && setDragIdState(id), 0);
    else setDragIdState(null);
  };
  const [over, setOver] = useState<string | null>(null);
  const all = useHub((s) => s.tasks);

  const dropOn = async (c: Column) => {
    const id = dragRef.current;
    const t = id ? all[id] : undefined;
    setDragId(null);
    setOver(null);
    if (!t || !c.drop) return;
    const patch = c.drop(t);
    if (!patch) return;
    // un cambio di data è un rinvio: azzera i promemoria già suonati
    if (patch.due && Object.keys(patch).length === 1) await snoozeTask(t.id, patch.due);
    else await updateTask(t.id, patch);
    toast("success", `«${t.title}» → ${c.title}`);
  };

  // ------------------------------------------------ scorrimento orizzontale con frecce
  const scroller = useRef<HTMLDivElement>(null);
  const outer = useRef<HTMLDivElement>(null);
  // le colonne si allargano per riempire esattamente la vista: niente colonne tagliate a metà
  const [layout, setLayout] = useState({ w: 300, overflow: false });
  const [edges, setEdges] = useState({ left: false, right: false });
  const [visible, setVisible] = useState<string[]>([]);
  const fit = useCallback(() => {
    const W = outer.current?.clientWidth ?? 0;
    if (!W) return;
    const n = cols.length;
    let next: { w: number; overflow: boolean };
    if (n * COL_MIN + (n - 1) * GAP <= W) next = { w: Math.min(COL_MAX, Math.floor((W - (n - 1) * GAP) / n)), overflow: false };
    else {
      const avail = W - 2 * ARROWS;
      const k = Math.max(1, Math.floor((avail + GAP) / (COL_MIN + GAP)));
      next = { w: Math.floor((avail - (k - 1) * GAP) / k), overflow: true };
    }
    setLayout((l) => (l.w === next.w && l.overflow === next.overflow ? l : next));
  }, [cols.length]);
  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    const box = el.getBoundingClientRect();
    const vis: string[] = [];
    el.querySelectorAll<HTMLElement>("[data-column]").forEach((c) => {
      const r = c.getBoundingClientRect();
      const seen = Math.min(r.right, box.right) - Math.max(r.left, box.left);
      if (seen > r.width * 0.6) vis.push(c.dataset.column!);
    });
    setVisible((v) => (v.join() === vis.join() ? v : vis));
  }, []);
  useLayoutEffect(fit, [fit]);
  useLayoutEffect(measure, [measure, cols.length, by, layout]);
  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const ro = new ResizeObserver(() => (fit(), measure()));
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, measure]);
  // cambiando il raggruppamento si riparte dall'inizio
  useEffect(() => {
    // (scrollTo può restituire una promessa: non va usato come funzione di pulizia)
    void scroller.current?.scrollTo({ left: 0 });
  }, [by]);
  const step = (dir: 1 | -1) => {
    const el = scroller.current;
    if (!el) return;
    // una colonna alla volta, allineata al bordo
    const unit = layout.w + GAP;
    const target = (Math.round(el.scrollLeft / unit) + dir) * unit;
    el.scrollTo({ left: Math.max(0, Math.min(target, el.scrollWidth - el.clientWidth)), behavior: "smooth" });
  };
  const goTo = (key: string) => {
    const el = scroller.current;
    const col = el?.querySelector<HTMLElement>(`[data-column="${CSS.escape(key)}"]`);
    if (!el || !col) return;
    // se è già in vista non si muove nulla; altrimenti diventa la prima (o l'ultima) colonna visibile
    const start = col.offsetLeft;
    if (start >= el.scrollLeft - 2 && start + col.offsetWidth <= el.scrollLeft + el.clientWidth + 2) return;
    el.scrollTo({ left: start < el.scrollLeft ? start : start + col.offsetWidth - el.clientWidth, behavior: "smooth" });
  };
  const overflow = layout.overflow;

  return (
    <div className="flex flex-col gap-3">
      {/* indice delle colonne: mostra quali sono in vista e ci porta con un clic */}
      <nav aria-label="Colonne" className="flex flex-wrap items-center justify-center gap-1">
        {cols.map((c) => {
          const on = visible.includes(c.key);
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => goTo(c.key)}
              aria-current={on ? "true" : undefined}
              className={clsx("flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-all", on ? "bg-panel text-text shadow-[0_1px_2px_rgba(0,0,0,.06),0_0_0_1px_var(--line)]" : "text-faint hover:text-muted")}
            >
              <span className="h-2 w-2 rounded-full transition-opacity" style={{ background: c.color, opacity: on ? 1 : 0.45 }} />
              <span className="max-w-[140px] truncate">{c.title}</span>
              <span className="tabular opacity-60">{c.tasks.length}</span>
            </button>
          );
        })}
      </nav>
      <div className="relative" ref={outer}>
        <BoardArrow dir={-1} show={edges.left} onClick={() => step(-1)} dragging={!!dragId} />
        <BoardArrow dir={1} show={edges.right} onClick={() => step(1)} dragging={!!dragId} />
        <div
          ref={scroller}
          onScroll={measure}
          style={{ marginInline: overflow ? ARROWS : 0 }}
          className={clsx("board-scroller overflow-x-auto pb-3", !dragId && "snap-x snap-mandatory")}
          role="list"
          aria-label="Bacheca delle attività"
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return;
            if (e.key === "ArrowRight") (e.preventDefault(), step(1));
            if (e.key === "ArrowLeft") (e.preventDefault(), step(-1));
          }}
          onDragOver={(e) => {
            // vicino ai bordi la bacheca scorre da sola, per raggiungere le colonne nascoste
            const el = e.currentTarget;
            const r = el.getBoundingClientRect();
            if (e.clientX > r.right - 70) el.scrollLeft += 18;
            else if (e.clientX < r.left + 70) el.scrollLeft -= 18;
          }}
        >
          <div className="relative mx-auto flex w-max gap-[14px]">
            {cols.map((c) => {
              const cur = dragId ?? dragRef.current;
              const canDrop = !!cur && !!c.drop && !!all[cur] && c.drop(all[cur]) !== null;
              return (
                <section
                  key={c.key}
                  role="listitem"
                  aria-label={c.title}
                  data-column={c.key}
                  onDragOver={(e: DragEvent) => {
                    if (!canDrop) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (over !== c.key) setOver(c.key);
                  }}
                  onDragLeave={(e) => !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node) && setOver((o) => (o === c.key ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault();
                    void dropOn(c);
                  }}
                  style={{ width: layout.w }}
                  className={clsx(
                    "flex max-h-[calc(100vh-150px)] shrink-0 snap-start flex-col rounded-2xl border bg-panel-2/70 transition-colors",
                    over === c.key ? "border-accent bg-accent-soft/70" : "border-line",
                    dragId && !canDrop && "opacity-60",
                  )}
                >
                  <header className="flex shrink-0 items-center gap-2 px-3.5 pb-2 pt-3" title={c.hint}>
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                    <div className="min-w-0 flex-1">
                      {c.sub && by === "project" && <div className="truncate text-[10.5px] text-faint">{c.sub}</div>}
                      <div className="flex items-center gap-1.5 truncate text-[13px] font-semibold">
                        {c.key === "none" && <FolderX size={13} className="text-muted" />}
                        {c.key.startsWith("p") && by === "priority" && <Flag size={12} style={{ color: c.color }} fill={c.key !== "p0" ? c.color : "none"} />}
                        <span className="truncate">{c.title}</span>
                      </div>
                    </div>
                    <span className="rounded-full bg-panel px-2 py-0.5 text-[11.5px] font-medium tabular text-muted">{c.tasks.length}</span>
                  </header>
                  <div className="flex min-h-[60px] flex-1 flex-col gap-1.5 overflow-y-auto px-2 pb-2">
                    {c.tasks.map((t) => (
                      <Card key={t.id} task={t} now={now} by={by} dragging={dragId === t.id} onDragStart={() => setDragId(t.id)} onDragEnd={() => (setDragId(null), setOver(null))} />
                    ))}
                    {c.tasks.length === 0 && <div className="rounded-xl border border-dashed border-line px-3 py-5 text-center text-[12px] text-faint">{c.drop ? "Trascina qui le attività" : "Nessuna"}</div>}
                  </div>
                  {c.drop && <ColumnAdd column={c} />}
                </section>
              );
            })}
          </div>
        </div>
      </div>
      <p className="text-center text-[11.5px] text-faint">Trascina le schede tra le colonne per ripianificare{overflow ? " · frecce ai lati (o ← →) per scorrere" : ""}</p>
    </div>
  );
}

/** Freccia laterale: scorre la bacheca; durante un trascinamento basta passarci sopra. */
function BoardArrow({ dir, show, onClick, dragging }: { dir: 1 | -1; show: boolean; onClick: () => void; dragging: boolean }) {
  const timer = useRef<number>(0);
  useEffect(() => () => window.clearInterval(timer.current), []);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dir < 0 ? "Colonne precedenti" : "Colonne successive"}
      title={dir < 0 ? "Colonne precedenti (←)" : "Colonne successive (→)"}
      tabIndex={show ? 0 : -1}
      onDragEnter={() => {
        if (!dragging) return;
        window.clearInterval(timer.current);
        onClick();
        timer.current = window.setInterval(onClick, 650);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => window.clearInterval(timer.current)}
      onDrop={() => window.clearInterval(timer.current)}
      className={clsx(
        "absolute top-[180px] z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-panel text-muted shadow-[0_6px_20px_-8px_rgba(0,0,0,.35)] transition-all duration-200 hover:scale-105 hover:border-accent/50 hover:text-accent active:scale-95",
        dir < 0 ? "left-0" : "right-0",
        show ? "opacity-100" : "pointer-events-none scale-90 opacity-0",
      )}
    >
      {dir < 0 ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
    </button>
  );
}

function Card({ task, now, by, dragging, onDragStart, onDragEnd }: { task: Task; now: Date; by: BoardBy; dragging: boolean; onDragStart: () => void; onDragEnd: () => void }) {
  const openEditor = useUi((s) => s.openEditor);
  const selected = useUi((s) => s.editor?.id === task.id);
  const complete = useHub((s) => s.completeTask);
  const deleteTask = useHub((s) => s.deleteTask);
  return (
    <div
      role="button"
      tabIndex={0}
      data-task={task.id}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG, task.id);
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onClick={() => openEditor({ collection: "tasks", id: task.id })}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter") openEditor({ collection: "tasks", id: task.id });
        if (e.key === " ") (e.preventDefault(), complete(task.id));
        if (e.key === "Delete") deleteTask(task.id);
      }}
      className={clsx(
        "group relative flex cursor-grab gap-2.5 rounded-xl border bg-panel px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,.04)] transition-all hover:shadow-[0_4px_14px_-6px_rgba(0,0,0,.18)] focus-visible:outline-2 focus-visible:outline-accent active:cursor-grabbing",
        selected ? "border-accent" : "border-line",
        dragging && "rotate-1 opacity-50",
      )}
    >
      {by !== "priority" && task.priority > 0 && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-r-full" style={{ background: PRIORITY_COLORS[task.priority] }} />}
      <div className="pt-px" onClick={(e) => e.stopPropagation()}>
        <TaskCheck done={false} priority={task.priority} onToggle={() => complete(task.id)} size={17} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="line-clamp-3 break-words text-[13px] font-medium leading-snug">{task.title}</div>
        <div className="mt-1.5 empty:hidden [&>*]:flex-wrap">
          <TaskMeta task={task} showProject={by !== "project"} now={now} />
        </div>
      </div>
    </div>
  );
}

function ColumnAdd({ column }: { column: Column }) {
  const [open, setOpen] = useState(false);
  const addTask = useHub((s) => s.addTask);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mx-2 mb-2 flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[12.5px] text-muted hover:bg-panel hover:text-text">
        <Plus size={14} /> Aggiungi
      </button>
    );
  return (
    <div className="shrink-0 px-2 pb-2">
      <input
        autoFocus
        aria-label={`Nuova attività in ${column.title}`}
        placeholder="Cosa devi fare? Invio per aggiungere"
        onKeyDown={async (e) => {
          if (e.key === "Escape") setOpen(false);
          if (e.key === "Enter") {
            const v = e.currentTarget.value.trim();
            if (!v) return setOpen(false);
            const el = e.currentTarget;
            el.value = "";
            await addTask({ title: v, ...column.defaults });
          }
        }}
        onBlur={(e) => !e.currentTarget.value.trim() && setOpen(false)}
        className="h-9 w-full rounded-lg border border-accent bg-panel px-2.5 text-[13px] outline-none"
      />
    </div>
  );
}

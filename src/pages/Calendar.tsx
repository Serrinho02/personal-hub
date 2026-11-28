import clsx from "clsx";
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, Diamond, Plus, Repeat } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNow } from "../components/hooks";
import { PageHeader } from "../components/Shell";
import { TaskRow } from "../components/TaskRow";
import { Button, PRIORITY_COLORS, TaskCheck } from "../components/ui";
import { addDaysISO, addMinutesDT, datePart, formatDayHeader, formatLong, formatMonth, hasTime, minToTime, minutesBetween, parseLocal, rangeDays, relativeDay, startOfWeekISO, todayISO, WEEKDAYS_SHORT } from "../core/dates";
import { blankEvent } from "../core/model";
import { dayLoad, eventOccurrencesOn, isOpen, isOverdue, overlapsOn } from "../core/selectors";
import type { HubEvent, Task } from "../core/types";
import { list, useEvents, useHub, useTasks } from "../store/hub";
import { useUi } from "../store/ui";

type View = "day" | "week" | "month" | "agenda";
const HOUR_PX = 48;
const PX_PER_MIN = HOUR_PX / 60;
const SNAP = 15;

interface Block {
  key: string;
  kind: "event" | "task" | "deadline";
  id: string;
  title: string;
  start: string;
  end: string;
  color: string;
  recurring: boolean;
  task?: Task;
  event?: HubEvent;
  col: number;
  cols: number;
}

/** Disposizione a colonne degli elementi sovrapposti. */
function layout(blocks: Omit<Block, "col" | "cols">[]): Block[] {
  const sorted = [...blocks].sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end));
  const out: Block[] = [];
  let cluster: Block[] = [];
  let clusterEnd = "";
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((b) => b.col + 1));
    cluster.forEach((b) => (b.cols = cols));
    out.push(...cluster);
    cluster = [];
    clusterEnd = "";
  };
  for (const b of sorted) {
    if (cluster.length && b.start >= clusterEnd) flush();
    const used = new Set(cluster.filter((c) => c.end > b.start).map((c) => c.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ ...b, col, cols: 1 });
    if (b.end > clusterEnd) clusterEnd = b.end;
  }
  if (cluster.length) flush();
  return out;
}

function useDayData(days: string[]) {
  const tasks = useTasks();
  const events = useEvents();
  const projects = useHub((s) => s.projects);
  const categories = useHub((s) => s.settings.categories);
  const settings = useHub((s) => s.settings);
  return useMemo(() => {
    const catColor = (id?: string) => categories.find((c) => c.id === id)?.color;
    return days.map((d) => {
      const occ = eventOccurrencesOn(events, d);
      const timed: Omit<Block, "col" | "cols">[] = [];
      for (const o of occ) {
        if (o.event.allDay) continue;
        const s = datePart(o.start) < d ? `${d}T00:00` : o.start;
        const e = datePart(o.end) > d ? `${d}T23:59` : o.end;
        timed.push({ key: `e${o.event.id}${o.start}`, kind: "event", id: o.event.id, title: o.event.title, start: s, end: e, color: (o.event.projectId && projects[o.event.projectId]?.color) || catColor(o.event.categoryId) || "#6366f1", recurring: !!o.event.recurrence, event: o.event });
      }
      for (const t of tasks) {
        if (!isOpen(t) && t.status !== "done") continue;
        if (t.plannedStart && datePart(t.plannedStart) === d) {
          const end = t.plannedEnd && t.plannedEnd > t.plannedStart ? t.plannedEnd : addMinutesDT(t.plannedStart, t.estimate ?? 60);
          timed.push({ key: `t${t.id}`, kind: "task", id: t.id, title: t.title, start: t.plannedStart, end: datePart(end) > d ? `${d}T23:59` : end, color: "#10b981", recurring: false, task: t });
        } else if (t.due && hasTime(t.due) && datePart(t.due) === d && isOpen(t)) {
          timed.push({ key: `d${t.id}`, kind: "deadline", id: t.id, title: t.title, start: t.due, end: addMinutesDT(t.due, 25), color: PRIORITY_COLORS[Math.max(2, t.priority)], recurring: false, task: t });
        }
      }
      const allDayEvents = occ.filter((o) => o.event.allDay);
      const dueTasks = tasks.filter((t) => isOpen(t) && t.due && !hasTime(t.due) && datePart(t.due) === d && !(t.plannedStart && datePart(t.plannedStart) === d));
      const milestones = list(projects).flatMap((p) => p.milestones.filter((m) => m.date === d).map((m) => ({ m, p })));
      return { date: d, blocks: layout(timed), allDayEvents, dueTasks, milestones, load: dayLoad(tasks, events, settings, d), overlaps: overlapsOn(tasks, events, d) };
    });
  }, [days, tasks, events, projects, categories, settings]);
}

// ------------------------------------------------------------------ griglia oraria

interface DragState {
  mode: "move" | "resize";
  block: Block;
  startX: number;
  startY: number;
  dayIndex: number;
  dMin: number;
  dDay: number;
}

function TimeGrid({ days }: { days: string[] }) {
  const data = useDayData(days);
  const now = useNow(60_000);
  const today = todayISO(now);
  const updateTask = useHub((s) => s.updateTask);
  const updateEvent = useHub((s) => s.updateEvent);
  const completeTask = useHub((s) => s.completeTask);
  const reopenTask = useHub((s) => s.reopenTask);
  const openEditor = useUi((s) => s.openEditor);
  const setEventDraft = useUi((s) => s.setEventDraft);
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [drag, setDragState] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const setDrag = (d: DragState | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  const [dropHint, setDropHint] = useState<{ day: number; min: number } | null>(null);
  const workStart = useHub((s) => s.settings.workStart);

  useEffect(() => {
    const h = parseInt(workStart.slice(0, 2), 10) || 8;
    scrollRef.current?.scrollTo({ top: Math.max(0, (h - 1) * HOUR_PX) });
  }, [workStart]);

  const colWidth = () => (gridRef.current ? gridRef.current.getBoundingClientRect().width / days.length : 1);
  const minFromY = (clientY: number) => {
    const r = gridRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(24 * 60 - SNAP, Math.round((clientY - r.top) / PX_PER_MIN / SNAP) * SNAP));
  };
  const dayFromX = (clientX: number) => {
    const r = gridRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(days.length - 1, Math.floor((clientX - r.left) / colWidth())));
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: MouseEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const dMin = Math.round((e.clientY - cur.startY) / PX_PER_MIN / SNAP) * SNAP;
      const dDay = cur.mode === "move" ? Math.round((e.clientX - cur.startX) / colWidth()) : 0;
      if (dMin !== cur.dMin || dDay !== cur.dDay) setDrag({ ...cur, dMin, dDay });
    };
    const up = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      if (d.dMin !== 0 || d.dDay !== 0) commit(d);
      else openEditor({ collection: d.block.kind === "event" ? "events" : "tasks", id: d.block.id });
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [drag?.block.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const shifted = (b: Block, d: DragState | null) => {
    if (!d || d.block.key !== b.key) return { start: b.start, end: b.end, day: 0 };
    if (d.mode === "resize") {
      const end = addMinutesDT(b.end, d.dMin);
      return { start: b.start, end: end <= addMinutesDT(b.start, SNAP) ? addMinutesDT(b.start, SNAP) : end, day: 0 };
    }
    return { start: addMinutesDT(b.start, d.dMin), end: addMinutesDT(b.end, d.dMin), day: d.dDay };
  };

  const commit = (d: DragState) => {
    const b = d.block;
    const s = shifted(b, d);
    const start = addMinutesDT(s.start, d.dDay * 1440);
    const end = addMinutesDT(s.end, d.dDay * 1440);
    if (b.kind === "event" && b.event) {
      if (b.event.recurrence) return;
      updateEvent(b.id, { start, end });
    } else if (b.kind === "task") {
      updateTask(b.id, { plannedStart: start, plannedEnd: end });
    } else if (b.kind === "deadline" && b.task) {
      updateTask(b.id, { due: start });
    }
  };

  const onDrop = (e: React.DragEvent) => {
    const id = e.dataTransfer.getData("text/task-id");
    setDropHint(null);
    if (!id) return;
    e.preventDefault();
    const t = useHub.getState().tasks[id];
    if (!t) return;
    const day = days[dayFromX(e.clientX)];
    const start = `${day}T${minToTime(minFromY(e.clientY))}`;
    updateTask(id, { plannedStart: start, plannedEnd: addMinutesDT(start, t.estimate ?? 60) });
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/* intestazioni giorni + riga "tutto il giorno" */}
      <div className="flex border-b border-line">
        <div className="w-14 shrink-0" />
        {data.map((d) => (
          <div key={d.date} className="min-w-0 flex-1 border-l border-line px-1.5 pb-1.5 pt-2">
            <div className="flex items-baseline gap-1.5 px-1">
              <span className={clsx("text-[12px] font-medium capitalize", d.date === today ? "text-accent" : "text-muted")}>{formatDayHeader(d.date)}</span>
              {d.load.overloaded && (
                <span title="Giornata sovraccarica" className="text-danger">
                  <AlertTriangle size={12} />
                </span>
              )}
              {d.overlaps.length > 0 && <span className="text-[10.5px] text-warn" title={d.overlaps.map(([a, b]) => `${a.title} ↔ ${b.title}`).join("\n")}>{d.overlaps.length} sovrapp.</span>}
              <span className="ml-auto text-[10.5px] tabular text-faint">{Math.round(((d.load.eventsMin + d.load.tasksMin) / 60) * 10) / 10}h</span>
            </div>
            <div
              className="mt-1 flex min-h-[26px] flex-col gap-0.5"
              onDragOver={(e) => e.dataTransfer.types.includes("text/task-id") && e.preventDefault()}
              onDrop={(e) => {
                const id = e.dataTransfer.getData("text/task-id");
                if (id) updateTask(id, { due: d.date, plannedStart: undefined, plannedEnd: undefined });
              }}
            >
              {d.milestones.map(({ m, p }) => (
                <div key={m.id} className="flex items-center gap-1 truncate rounded px-1.5 py-0.5 text-[11px] font-medium" style={{ color: p.color, background: `color-mix(in srgb, ${p.color} 14%, transparent)` }} title={`${p.name}: ${m.title}`}>
                  <Diamond size={10} /> {m.title}
                </div>
              ))}
              {d.allDayEvents.map((o) => (
                <button key={o.event.id + o.start} type="button" onClick={() => openEditor({ collection: "events", id: o.event.id })} className="truncate rounded bg-accent px-1.5 py-0.5 text-left text-[11px] font-medium text-white">
                  {o.event.title}
                </button>
              ))}
              {d.dueTasks.map((t) => (
                <div
                  key={t.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("text/task-id", t.id)}
                  onClick={() => openEditor({ collection: "tasks", id: t.id })}
                  className={clsx("flex cursor-grab items-center gap-1 truncate rounded border px-1.5 py-0.5 text-[11px]", isOverdue(t) ? "border-danger/40 text-danger" : "border-line bg-panel")}
                  title="Scadenza senza orario: trascina nella griglia per pianificare"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: PRIORITY_COLORS[t.priority] }} />
                  <span className="truncate">{t.title}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {/* griglia */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative flex" style={{ height: 24 * HOUR_PX }}>
          <div className="w-14 shrink-0">
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="relative text-right text-[10.5px] tabular text-faint" style={{ height: HOUR_PX }}>
                <span className="absolute -top-1.5 right-2">{h > 0 ? `${String(h).padStart(2, "0")}:00` : ""}</span>
              </div>
            ))}
          </div>
          <div
            ref={gridRef}
            className="relative flex flex-1"
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes("text/task-id")) return;
              e.preventDefault();
              setDropHint({ day: dayFromX(e.clientX), min: minFromY(e.clientY) });
            }}
            onDragLeave={() => setDropHint(null)}
            onDrop={onDrop}
          >
            {data.map((d, di) => (
              <div
                key={d.date}
                className={clsx("relative min-w-0 flex-1 border-l border-line", d.date === today && "bg-accent-soft/40")}
                onDoubleClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const start = `${d.date}T${minToTime(minFromY(e.clientY))}`;
                  setEventDraft(blankEvent({ start, end: addMinutesDT(start, 60) }));
                }}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} className="pointer-events-none border-t border-line/70" style={{ height: HOUR_PX }}>
                    <div className="border-t border-dashed border-line/40" style={{ marginTop: HOUR_PX / 2 - 1 }} />
                  </div>
                ))}
                {d.date === today && (
                  <div className="pointer-events-none absolute left-0 right-0 z-20 border-t-2 border-danger" style={{ top: (now.getHours() * 60 + now.getMinutes()) * PX_PER_MIN }}>
                    <div className="-ml-1 -mt-[5px] h-2 w-2 rounded-full bg-danger" />
                  </div>
                )}
                {dropHint && dropHint.day === di && <div className="pointer-events-none absolute left-1 right-1 z-10 rounded-md border-2 border-dashed border-accent bg-accent/10" style={{ top: dropHint.min * PX_PER_MIN, height: 60 * PX_PER_MIN }} />}
                {d.blocks.map((b) => {
                  const s = shifted(b, drag);
                  const top = (parseLocal(s.start).getHours() * 60 + parseLocal(s.start).getMinutes() + (datePart(s.start) > d.date ? 1440 : 0)) * PX_PER_MIN;
                  const height = Math.max(18, minutesBetween(s.start, s.end) * PX_PER_MIN - 2);
                  const width = 100 / b.cols;
                  const done = b.task?.status === "done";
                  const isDragging = drag?.block.key === b.key;
                  return (
                    <div
                      key={b.key}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        e.preventDefault();
                        setDrag({ mode: "move", block: b, startX: e.clientX, startY: e.clientY, dayIndex: di, dMin: 0, dDay: 0 });
                      }}
                      className={clsx(
                        "absolute z-10 cursor-grab overflow-hidden rounded-md px-1.5 py-1 text-[11.5px] leading-tight shadow-sm transition-shadow hover:shadow-md",
                        b.kind === "deadline" && "border border-dashed",
                        isDragging && "z-30 opacity-80 shadow-lg",
                        done && "opacity-50",
                      )}
                      style={{
                        top,
                        height,
                        left: `calc(${b.col * width}% + 2px + ${s.day * 100}%)`,
                        width: `calc(${width}% - 4px)`,
                        background: b.kind === "event" ? `color-mix(in srgb, ${b.color} 18%, var(--panel))` : b.kind === "task" ? `color-mix(in srgb, ${b.color} 14%, var(--panel))` : "var(--panel)",
                        ...(b.kind === "deadline" ? { borderColor: b.color, borderLeftWidth: 3 } : { borderLeft: `3px solid ${b.color}` }),
                      }}
                      title={`${b.title}\n${b.start.slice(11, 16)}–${b.end.slice(11, 16)}${b.recurring ? "\nEvento ricorrente: modificalo dall'editor" : ""}`}
                    >
                      <div className="flex items-start gap-1">
                        {b.task && (
                          <span onMouseDown={(e) => e.stopPropagation()}>
                            <TaskCheck size={13} done={done} priority={b.task.priority} onToggle={() => (done ? reopenTask(b.id) : completeTask(b.id))} />
                          </span>
                        )}
                        <span className={clsx("min-w-0 flex-1 font-medium", b.kind === "deadline" && "truncate", done && "line-through")}>
                          {b.kind === "deadline" && "⏰ "}
                          {b.title}
                        </span>
                        {b.recurring && <Repeat size={10} className="shrink-0 text-muted" />}
                      </div>
                      {height > 30 && (
                        <div className="mt-0.5 tabular text-muted">
                          {s.start.slice(11, 16)}
                          {b.kind !== "deadline" && `–${s.end.slice(11, 16)}`}
                          {b.event?.location ? ` · ${b.event.location}` : ""}
                        </div>
                      )}
                      {b.kind !== "deadline" && !b.recurring && (
                        <div
                          className="absolute bottom-0 left-0 right-0 h-1.5 cursor-ns-resize"
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            setDrag({ mode: "resize", block: b, startX: e.clientX, startY: e.clientY, dayIndex: di, dMin: 0, dDay: 0 });
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ pannello "da pianificare"

function PlanPanel({ from, to }: { from: string; to: string }) {
  const tasks = useTasks();
  const now = new Date();
  const today = todayISO(now);
  const items = useMemo(
    () =>
      tasks
        .filter((t) => isOpen(t) && t.status !== "waiting" && !t.plannedStart)
        .filter((t) => (t.due ? datePart(t.due) <= to : t.priority >= 3))
        .sort((a, b) => Number(isOverdue(b, now)) - Number(isOverdue(a, now)) || (a.due ?? "9").localeCompare(b.due ?? "9") || b.priority - a.priority),
    [tasks, to], // eslint-disable-line react-hooks/exhaustive-deps
  );
  void from;
  return (
    <aside className="flex w-72 shrink-0 flex-col border-l border-line bg-panel">
      <div className="border-b border-line px-4 py-3">
        <div className="text-[13px] font-semibold">Da pianificare</div>
        <div className="text-[11.5px] text-muted">Trascina nella griglia per bloccare il tempo ({today === from ? "da oggi" : "nel periodo"}).</div>
      </div>
      <div className="flex-1 overflow-y-auto p-1.5">
        {items.length === 0 ? <div className="px-3 py-6 text-center text-[12px] text-faint">Nessuna attività da pianificare in questo periodo.</div> : items.map((t) => <TaskRow key={t.id} task={t} compact now={now} />)}
      </div>
    </aside>
  );
}

// ------------------------------------------------------------------ mese

function MonthView({ anchor, onPickDay }: { anchor: string; onPickDay: (d: string) => void }) {
  const first = anchor.slice(0, 8) + "01";
  const start = startOfWeekISO(first);
  const days = rangeDays(start, 42);
  const data = useDayData(days);
  const today = todayISO();
  const updateTask = useHub((s) => s.updateTask);
  const openEditor = useUi((s) => s.openEditor);
  const [over, setOver] = useState<string | null>(null);
  return (
    <div className="flex min-h-0 flex-1 flex-col px-6 pb-6">
      <div className="grid grid-cols-7 border-b border-line">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <div key={d} className="px-2 py-1.5 text-[11.5px] font-medium uppercase text-muted">
            {WEEKDAYS_SHORT[d]}
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
        {data.map((d) => {
          const inMonth = d.date.slice(0, 7) === anchor.slice(0, 7);
          const items = [
            ...d.milestones.map(({ m, p }) => ({ key: m.id, label: m.title, color: p.color, onClick: () => useUi.getState().navigate({ page: "project", id: p.id }), icon: "◆" })),
            ...eventsOf(d).map((x) => ({ ...x, onClick: () => openEditor({ collection: "events", id: x.id }) })),
            ...d.dueTasks.map((t) => ({ key: t.id, label: t.title, color: PRIORITY_COLORS[t.priority], onClick: () => openEditor({ collection: "tasks", id: t.id }), icon: "○", taskId: t.id })),
            ...d.blocks.filter((b) => b.kind !== "event").map((b) => ({ key: b.key, label: `${b.start.slice(11, 16)} ${b.title}`, color: b.color, onClick: () => openEditor({ collection: "tasks", id: b.id }), icon: "○", taskId: b.id })),
          ];
          return (
            <div
              key={d.date}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes("text/task-id")) {
                  e.preventDefault();
                  setOver(d.date);
                }
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                setOver(null);
                const id = e.dataTransfer.getData("text/task-id");
                const t = useHub.getState().tasks[id];
                if (t) updateTask(id, { due: t.due && hasTime(t.due) ? d.date + t.due.slice(10) : d.date, plannedStart: undefined, plannedEnd: undefined, snoozeCount: t.snoozeCount + (t.due && t.due < d.date ? 1 : 0) });
              }}
              className={clsx("flex min-h-0 flex-col overflow-hidden border-b border-r border-line p-1", !inMonth && "bg-panel-2/50", d.load.overloaded && inMonth && "bg-danger-soft", over === d.date && "ring-2 ring-inset ring-accent")}
            >
              <button type="button" onClick={() => onPickDay(d.date)} className={clsx("mb-0.5 self-start rounded-full px-1.5 text-[12px] tabular hover:bg-hover", d.date === today ? "bg-accent font-semibold text-white hover:bg-accent" : inMonth ? "" : "text-faint")}>
                {parseInt(d.date.slice(8), 10)}
              </button>
              <div className="flex min-h-0 flex-col gap-px">
                {items.slice(0, 4).map((x) => (
                  <button
                    key={x.key}
                    type="button"
                    draggable={"taskId" in x}
                    onDragStart={(e) => "taskId" in x && e.dataTransfer.setData("text/task-id", (x as { taskId: string }).taskId)}
                    onClick={x.onClick}
                    className="flex items-center gap-1 truncate rounded px-1 text-left text-[11px] hover:bg-hover"
                  >
                    <span style={{ color: x.color }}>{x.icon}</span>
                    <span className="truncate">{x.label}</span>
                  </button>
                ))}
                {items.length > 4 && (
                  <button type="button" onClick={() => onPickDay(d.date)} className="px-1 text-left text-[10.5px] text-muted hover:underline">
                    altri {items.length - 4}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function eventsOf(d: { allDayEvents: { event: HubEvent; start: string }[]; blocks: Block[] }) {
  return [
    ...d.allDayEvents.map((o) => ({ key: o.event.id + o.start, id: o.event.id, label: o.event.title, color: "#6366f1", icon: "■" })),
    ...d.blocks.filter((b) => b.kind === "event").map((b) => ({ key: b.key, id: b.id, label: `${b.start.slice(11, 16)} ${b.title}`, color: b.color, icon: "■" })),
  ];
}

// ------------------------------------------------------------------ agenda

function AgendaView({ from }: { from: string }) {
  const days = useMemo(() => rangeDays(from, 30), [from]);
  const data = useDayData(days);
  const openEditor = useUi((s) => s.openEditor);
  const today = todayISO();
  const filled = data.filter((d) => d.allDayEvents.length + d.blocks.length + d.dueTasks.length + d.milestones.length > 0);
  return (
    <div className="flex-1 overflow-y-auto px-8 pb-10">
      {filled.length === 0 && <div className="py-10 text-center text-[13px] text-faint">Nessun impegno nei prossimi 30 giorni.</div>}
      {filled.map((d) => (
        <section key={d.date} className="mb-4 flex gap-6 border-b border-line pb-3">
          <div className="w-32 shrink-0 pt-1">
            <div className={clsx("text-[13px] font-semibold capitalize", d.date === today && "text-accent")}>{relativeDay(d.date, today)}</div>
            <div className="text-[11.5px] capitalize text-muted">{formatLong(d.date)}</div>
          </div>
          <div className="flex flex-1 flex-col gap-1">
            {d.milestones.map(({ m, p }) => (
              <div key={m.id} className="flex items-center gap-2 text-[13px]" style={{ color: p.color }}>
                <Diamond size={12} /> Milestone «{m.title}» · {p.name}
              </div>
            ))}
            {d.allDayEvents.map((o) => (
              <button key={o.event.id + o.start} type="button" onClick={() => openEditor({ collection: "events", id: o.event.id })} className="flex gap-3 rounded px-1 text-left text-[13px] hover:bg-hover">
                <span className="w-24 text-muted">Tutto il giorno</span>
                <span className="font-medium">{o.event.title}</span>
              </button>
            ))}
            {d.blocks.map((b) => (
              <button key={b.key} type="button" onClick={() => openEditor({ collection: b.kind === "event" ? "events" : "tasks", id: b.id })} className="flex gap-3 rounded px-1 text-left text-[13px] hover:bg-hover">
                <span className="w-24 tabular text-muted">
                  {b.start.slice(11, 16)}
                  {b.kind !== "deadline" && `–${b.end.slice(11, 16)}`}
                </span>
                <span className="h-4 w-1 shrink-0 self-center rounded" style={{ background: b.color }} />
                <span className={clsx(b.kind === "event" && "font-medium")}>
                  {b.kind === "deadline" ? "Scadenza: " : b.kind === "task" ? "Blocco: " : ""}
                  {b.title}
                </span>
              </button>
            ))}
            {d.dueTasks.map((t) => (
              <TaskRow key={t.id} task={t} compact />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ pagina

export function CalendarPage() {
  const routeId = useUi((s) => (s.route.page === "calendar" ? s.route.id : undefined));
  const setEventDraft = useUi((s) => s.setEventDraft);
  const [view, setView] = useState<View>(() => (routeId ? "day" : "week"));
  const [anchor, setAnchor] = useState(() => routeId ?? todayISO());
  useEffect(() => {
    if (routeId) {
      setAnchor(routeId);
      setView("day");
    }
  }, [routeId]);
  const weekStart = startOfWeekISO(anchor);
  const days = view === "day" ? [anchor] : rangeDays(weekStart, 7);
  const step = (dir: number) => {
    if (view === "day") setAnchor(addDaysISO(anchor, dir));
    else if (view === "week") setAnchor(addDaysISO(anchor, 7 * dir));
    else if (view === "agenda") setAnchor(addDaysISO(anchor, 30 * dir));
    else {
      const d = parseLocal(anchor.slice(0, 8) + "01");
      d.setMonth(d.getMonth() + dir);
      setAnchor(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`);
    }
  };
  const title = view === "month" ? formatMonth(anchor) : view === "day" ? formatLong(anchor) : view === "agenda" ? `Dal ${formatLong(anchor)}` : `${formatDayHeader(weekStart)} – ${formatDayHeader(addDaysISO(weekStart, 6))} ${formatMonth(addDaysISO(weekStart, 6))}`;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Calendario"
        icon={<CalendarDays size={22} />}
        subtitle={<span className="capitalize">{title}</span>}
        actions={
          <>
            <div className="flex overflow-hidden rounded-md border border-line">
              {(["day", "week", "month", "agenda"] as View[]).map((v) => (
                <button key={v} type="button" onClick={() => setView(v)} className={clsx("h-8 px-3 text-[12.5px]", view === v ? "bg-accent text-white" : "bg-panel hover:bg-hover")}>
                  {{ day: "Giorno", week: "Settimana", month: "Mese", agenda: "Agenda" }[v]}
                </button>
              ))}
            </div>
            <Button variant="ghost" onClick={() => step(-1)} aria-label="Precedente">
              <ChevronLeft size={16} />
            </Button>
            <Button onClick={() => setAnchor(todayISO())}>Oggi</Button>
            <Button variant="ghost" onClick={() => step(1)} aria-label="Successivo">
              <ChevronRight size={16} />
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const d = view === "day" ? anchor : todayISO();
                setEventDraft(blankEvent({ start: `${d}T09:00`, end: `${d}T10:00` }));
              }}
            >
              <Plus size={15} /> Evento
            </Button>
          </>
        }
      />
      {view === "month" && (
        <MonthView
          anchor={anchor}
          onPickDay={(d) => {
            setAnchor(d);
            setView("day");
          }}
        />
      )}
      {view === "agenda" && <AgendaView from={anchor} />}
      {(view === "week" || view === "day") && (
        <div className="flex min-h-0 flex-1 border-t border-line">
          <TimeGrid days={days} />
          <PlanPanel from={days[0]} to={days[days.length - 1]} />
        </div>
      )}
      {(view === "week" || view === "day") && <div className="border-t border-line px-6 py-1.5 text-[11px] text-faint">Doppio clic su uno spazio vuoto per creare un evento · trascina per spostare · bordo inferiore per cambiare durata</div>}
    </div>
  );
}

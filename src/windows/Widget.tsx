import clsx from "clsx";
import { AlarmClock, Bell, CalendarClock, ExternalLink, Pin, PinOff, StickyNote, Target, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNow } from "../components/hooks";
import { QuickAdd } from "../components/QuickAdd";
import { SnoozeMenu } from "../components/SnoozeMenu";
import { DueBadge } from "../components/TaskRow";
import { Toasts } from "../components/Shell";
import { IconButton, TaskCheck } from "../components/ui";
import { addDaysISO, datePart, formatWhen, parseLocal, todayISO } from "../core/dates";
import { reminderTime } from "../core/schedule";
import { computeFocus, isOpen, isOverdue, nextEvent } from "../core/selectors";
import type { Task } from "../core/types";
import { useBackendEvents, useTheme } from "../effects";
import { backend } from "../lib/backend";
import { useEvents, useHub, useTasks } from "../store/hub";

function Row({ task, now, note }: { task: Task; now: Date; note?: string }) {
  const complete = useHub((s) => s.completeTask);
  const done = task.status === "done";
  return (
    <div className="group flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-hover">
      <div className="pt-px">
        <TaskCheck size={16} done={done} priority={task.priority} onToggle={() => complete(task.id)} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] leading-snug">{task.title}</div>
        <div className="mt-0.5 flex items-center gap-1">
          <DueBadge task={task} now={now} />
          {note && <span className="truncate text-[10.5px] text-faint">{note}</span>}
        </div>
      </div>
      <div className="flex opacity-0 transition-opacity group-hover:opacity-100">
        <SnoozeMenu task={task} />
        <IconButton title="Apri nell'app" onClick={() => backend().windowShow("main", `task:${task.id}`)}>
          <ExternalLink size={13} />
        </IconButton>
      </div>
    </div>
  );
}

function Group({ icon, title, count, tone, children }: { icon: ReactNode; title: string; count: number; tone?: string; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <section className="mb-2">
      <div className="flex items-center gap-1.5 px-2 pb-0.5 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: tone ?? "var(--muted)" }}>
        {icon} {title} <span className="font-normal text-faint">{count}</span>
      </div>
      {children}
    </section>
  );
}

export function WidgetApp() {
  useTheme();
  useBackendEvents();
  const status = useHub((s) => s.status);
  const tasks = useTasks();
  const events = useEvents();
  const settings = useHub((s) => s.settings);
  const projects = useHub((s) => s.projects);
  const now = useNow(30_000);
  const [pinned, setPinned] = useState(true);
  useEffect(() => {
    useHub.getState().boot();
    const p = backend().on("hub://reloaded", () => useHub.getState().reload().catch(() => {}));
    return () => {
      p.then((u) => u());
    };
  }, []);
  const d = useMemo(() => {
    const today = todayISO(now);
    const overdue = tasks.filter((t) => isOverdue(t, now)).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
    const ids = new Set(overdue.map((t) => t.id));
    const focus = computeFocus(tasks, events, settings, projects, now).entries.filter((e) => !ids.has(e.task.id)).slice(0, 7);
    const shown = new Set([...ids, ...focus.map((e) => e.task.id)]);
    const upcoming = tasks
      .filter((t) => isOpen(t) && t.due && !shown.has(t.id) && datePart(t.due) > today && datePart(t.due) <= addDaysISO(today, 3))
      .sort((a, b) => a.due!.localeCompare(b.due!))
      .slice(0, 5);
    const reminders = tasks
      .filter(isOpen)
      .flatMap((t) => t.reminders.filter((r) => !r.firedAt).map((r) => ({ t, at: reminderTime(t, r, settings) })))
      .filter((x) => x.at && x.at.getTime() >= now.getTime() && todayISO(x.at) === today)
      .sort((a, b) => a.at!.getTime() - b.at!.getTime());
    return { overdue, focus, upcoming, reminders, next: nextEvent(events, now) };
  }, [tasks, events, settings, projects, now]);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-bg">
      <header data-tauri-drag-region className="flex h-9 shrink-0 items-center gap-1 border-b border-line bg-panel pl-3 pr-1">
        <Target size={14} className="pointer-events-none text-accent" />
        <span data-tauri-drag-region className="flex-1 text-[12.5px] font-semibold">
          Oggi · {now.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" })}
        </span>
        <IconButton
          title={pinned ? "Non tenere in primo piano" : "Tieni in primo piano"}
          onClick={() => {
            backend().setAlwaysOnTop(!pinned);
            setPinned(!pinned);
          }}
        >
          {pinned ? <Pin size={13} /> : <PinOff size={13} />}
        </IconButton>
        <IconButton title="Blocco appunti" onClick={() => backend().windowShow("notepad")}>
          <StickyNote size={13} />
        </IconButton>
        <IconButton title="Apri Personal Hub" onClick={() => backend().windowShow("main")}>
          <ExternalLink size={13} />
        </IconButton>
        <IconButton title="Nascondi" onClick={() => backend().windowHide("widget")}>
          <X size={14} />
        </IconButton>
      </header>
      {status !== "ready" ? (
        <div className="p-4 text-center text-[12px] text-muted">Apri Personal Hub per scegliere la cartella dei dati.</div>
      ) : (
        <>
          <div className="p-2">
            <QuickAdd source="widget" placeholder="Aggiungi… (es. «chiamare Marco domani alle 10»)" className="text-[12.5px]" />
          </div>
          {d.next && (
            <button type="button" onClick={() => backend().windowShow("main", `event:${d.next!.event.id}`)} className="mx-2 mb-1 flex items-center gap-2 rounded-md border-l-[3px] border-accent bg-panel px-2 py-1.5 text-left">
              <CalendarClock size={14} className="shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-medium">{d.next.event.title}</div>
                <div className="text-[11px] text-muted">
                  {formatWhen(d.next.start)}
                  {(() => {
                    const m = Math.round((parseLocal(d.next!.start).getTime() - now.getTime()) / 60000);
                    return m > 0 && m < 120 ? ` · tra ${m} min` : m <= 0 ? " · in corso" : "";
                  })()}
                </div>
              </div>
            </button>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-2">
            <Group icon={<AlarmClock size={11} />} title="In ritardo" count={d.overdue.length} tone="var(--danger)">
              {d.overdue.map((t) => (
                <Row key={t.id} task={t} now={now} />
              ))}
            </Group>
            <Group icon={<Target size={11} />} title="Priorità di oggi" count={d.focus.length}>
              {d.focus.map((e) => (
                <Row key={e.task.id} task={e.task} now={now} note={e.reasons[0]} />
              ))}
            </Group>
            <Group icon={<Bell size={11} />} title="Promemoria di oggi" count={d.reminders.length}>
              {d.reminders.map((r, i) => (
                <div key={i} className="flex items-center gap-2 px-2 py-1 text-[12px]">
                  <span className="w-10 tabular text-accent">
                    {String(r.at!.getHours()).padStart(2, "0")}:{String(r.at!.getMinutes()).padStart(2, "0")}
                  </span>
                  <span className="truncate">{r.t.title}</span>
                </div>
              ))}
            </Group>
            <Group icon={<CalendarClock size={11} />} title="Prossime scadenze" count={d.upcoming.length}>
              {d.upcoming.map((t) => (
                <Row key={t.id} task={t} now={now} />
              ))}
            </Group>
            {d.overdue.length + d.focus.length + d.upcoming.length === 0 && <div className={clsx("px-3 py-6 text-center text-[12px] text-faint")}>Niente in programma. Goditi la giornata.</div>}
          </div>
        </>
      )}
      <Toasts />
    </div>
  );
}

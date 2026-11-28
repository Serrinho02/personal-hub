import { AlarmClock, CalendarDays, Hourglass, Sparkles, Sun, Target } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { addDaysISO, datePart, formatLong, todayISO } from "../core/dates";
import { computeFocus, eventOccurrencesOn, followUpDue, isOpen, isOverdue } from "../core/selectors";
import { useEvents, useHub, useTasks } from "../store/hub";
import { useUi } from "../store/ui";
import { TaskRow } from "./TaskRow";
import { Button, Modal } from "./ui";

function Block({ icon, title, count, children, tone }: { icon: ReactNode; title: string; count: number; children: ReactNode; tone?: string }) {
  return (
    <section className="mb-4">
      <div className="mb-1 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide" style={{ color: tone ?? "var(--muted)" }}>
        {icon}
        {title}
        <span className="font-normal text-faint">{count}</span>
      </div>
      {count === 0 ? <div className="px-2 py-1 text-[12.5px] text-faint">Niente da segnalare.</div> : children}
    </section>
  );
}

/** Morning Briefing: la giornata in sei blocchi. */
export function Briefing() {
  const open = useUi((s) => s.briefingOpen);
  const setBriefing = useUi((s) => s.setBriefing);
  const tasks = useTasks();
  const events = useEvents();
  const settings = useHub((s) => s.settings);
  const projects = useHub((s) => s.projects);
  const updateSettings = useHub((s) => s.updateSettings);
  const data = useMemo(() => {
    const now = new Date();
    const today = todayISO(now);
    const open = tasks.filter(isOpen);
    const focus = computeFocus(tasks, events, settings, projects, now);
    const overdue = open.filter((t) => isOverdue(t, now)).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
    const important = open
      .filter((t) => t.due && !isOverdue(t, now) && datePart(t.due) <= addDaysISO(today, 7) && t.priority >= 3)
      .sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
    const agenda = eventOccurrencesOn(events, today);
    const waiting = open.filter((t) => t.status === "waiting").sort((a, b) => Number(followUpDue(b, today)) - Number(followUpDue(a, today)));
    const prepare = open.filter((t) => t.due && datePart(t.due) > addDaysISO(today, 0) && datePart(t.due) <= addDaysISO(today, 3) && t.priority < 3);
    return { today, focus: focus.entries.filter((e) => !isOverdue(e.task, now)), overdue, important, agenda, waiting, prepare };
  }, [tasks, events, settings, projects]);

  const close = () => {
    setBriefing(false);
    if (settings.lastBriefing !== data.today) updateSettings({ lastBriefing: data.today });
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Morning Briefing"
      width={680}
      footer={
        <Button variant="primary" onClick={close}>
          Iniziamo
        </Button>
      }
    >
      <div className="mb-4 flex items-center gap-3 rounded-lg bg-accent-soft px-4 py-3">
        <Sun size={22} className="text-accent" />
        <div>
          <div className="text-[15px] font-semibold capitalize">{formatLong(data.today)}</div>
          <div className="text-[12.5px] text-muted">
            {data.focus.length} da fare oggi · {data.overdue.length} in ritardo · {data.agenda.length} appuntamenti
          </div>
        </div>
      </div>
      <Block icon={<Target size={14} />} title="1. Cosa fare oggi" count={data.focus.length}>
        {data.focus.slice(0, 8).map((e) => (
          <TaskRow key={e.task.id} task={e.task} reasons={e.reasons} compact />
        ))}
      </Block>
      <Block icon={<AlarmClock size={14} />} title="2. Già in ritardo" count={data.overdue.length} tone="var(--danger)">
        {data.overdue.slice(0, 8).map((t) => (
          <TaskRow key={t.id} task={t} compact />
        ))}
      </Block>
      <Block icon={<Sparkles size={14} />} title="3. Scadenze importanti (7 giorni)" count={data.important.length}>
        {data.important.slice(0, 6).map((t) => (
          <TaskRow key={t.id} task={t} compact />
        ))}
      </Block>
      <Block icon={<CalendarDays size={14} />} title="4. Appuntamenti di oggi" count={data.agenda.length}>
        {data.agenda.map((o) => (
          <div key={o.event.id + o.start} className="flex gap-3 px-2 py-1 text-[13px]">
            <span className="w-24 shrink-0 tabular text-muted">{o.event.allDay ? "Tutto il giorno" : `${o.start.slice(11, 16)}–${o.end.slice(11, 16)}`}</span>
            <span>{o.event.title}</span>
            {o.event.location && <span className="text-faint">· {o.event.location}</span>}
          </div>
        ))}
      </Block>
      <Block icon={<Hourglass size={14} />} title="5. In attesa" count={data.waiting.length}>
        {data.waiting.slice(0, 6).map((t) => (
          <TaskRow key={t.id} task={t} compact />
        ))}
      </Block>
      <Block icon={<CalendarDays size={14} />} title="6. Da preparare per i prossimi giorni" count={data.prepare.length}>
        {data.prepare.slice(0, 6).map((t) => (
          <TaskRow key={t.id} task={t} compact />
        ))}
      </Block>
    </Modal>
  );
}

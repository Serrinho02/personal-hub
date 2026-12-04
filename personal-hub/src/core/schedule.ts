import { addDaysISO, datePart, hasTime, parseLocal, timeToMin, todayISO } from "./dates";
import { eventOccurrencesOn, isOpen, isOverdue } from "./selectors";
import type { HubEvent, Settings, Task } from "./types";

export interface ScheduleEntry {
  key: string;
  at: number;
  title: string;
  body: string;
}

const HORIZON_MS = 48 * 3600_000;

function inQuiet(d: Date, s: Settings): boolean {
  const m = d.getHours() * 60 + d.getMinutes();
  const a = timeToMin(s.notifications.quietStart);
  const b = timeToMin(s.notifications.quietEnd);
  return a <= b ? m >= a && m < b : m >= a || m < b;
}

/** Sposta un avviso automatico fuori dalle ore di silenzio. */
function shiftQuiet(d: Date, s: Settings): Date {
  if (!inQuiet(d, s)) return d;
  const end = timeToMin(s.notifications.quietEnd);
  const out = new Date(d);
  if (d.getHours() * 60 + d.getMinutes() >= end) out.setDate(out.getDate() + 1);
  out.setHours(Math.floor(end / 60), end % 60, 0, 0);
  return out;
}

export function reminderTime(task: Task, r: { at?: string; offsetMin?: number }, s: Settings): Date | undefined {
  if (r.at) return parseLocal(r.at);
  if (r.offsetMin === undefined || !task.due) return undefined;
  const base = hasTime(task.due) ? parseLocal(task.due) : parseLocal(`${datePart(task.due)}T${s.notifications.dueDayTime}`);
  return new Date(base.getTime() - r.offsetMin * 60000);
}

function dueLabel(t: Task): string {
  if (!t.due) return "";
  return hasTime(t.due) ? `Scade alle ${t.due.slice(11, 16)}` : "Scade oggi";
}

/** Notifiche delle prossime 48 ore, passate al timer del core Rust. */
export function buildSchedule(tasks: Task[], events: HubEvent[], s: Settings, now = new Date()): ScheduleEntry[] {
  if (!s.notifications.enabled) return [];
  const out: ScheduleEntry[] = [];
  const nowMs = now.getTime();
  const add = (key: string, d: Date | undefined, title: string, body: string) => {
    if (!d) return;
    const at = d.getTime();
    if (at >= nowMs - 60_000 && at <= nowMs + HORIZON_MS) out.push({ key, at, title, body });
  };

  for (const t of tasks) {
    if (!isOpen(t)) continue;
    // promemoria espliciti
    for (const r of t.reminders) {
      if (r.firedAt) continue;
      const d = reminderTime(t, r, s);
      if (d) add(`rem:${t.id}:${r.id}:${d.getTime()}`, d, t.title, t.due ? dueLabel(t) : "Promemoria");
    }
    // avviso automatico alla scadenza (se non c'è già un promemoria esplicito)
    if (t.due && t.reminders.length === 0) {
      if (hasTime(t.due)) {
        const d = new Date(parseLocal(t.due).getTime() - s.notifications.dueOffsetMin * 60000);
        add(`due:${t.id}:${t.due}`, shiftQuiet(d, s), t.title, `Scade alle ${t.due.slice(11, 16)}`);
      } else {
        add(`dueday:${t.id}:${t.due}`, shiftQuiet(parseLocal(`${t.due}T${s.notifications.dueDayTime}`), s), t.title, "Scade oggi");
      }
    }
    // sollecito di un'attesa
    if (t.status === "waiting" && t.waiting?.followUp) {
      add(`follow:${t.id}:${t.waiting.followUp}`, parseLocal(`${t.waiting.followUp}T${s.notifications.dueDayTime}`), `Sollecitare ${t.waiting.who}`, t.title);
    }
  }

  // eventi
  const today = todayISO(now);
  for (const day of [today, addDaysISO(today, 1), addDaysISO(today, 2)]) {
    for (const o of eventOccurrencesOn(events, day)) {
      if (datePart(o.start) !== day) continue;
      for (const off of o.event.reminderOffsets) {
        const base = o.event.allDay ? parseLocal(`${day}T${s.notifications.dueDayTime}`) : parseLocal(o.start);
        const d = new Date(base.getTime() - off * 60000);
        const when = o.event.allDay ? "Oggi" : off === 0 ? "Inizia ora" : `Alle ${o.start.slice(11, 16)}`;
        add(`ev:${o.event.id}:${o.start}:${off}`, d, o.event.title, [when, o.event.location].filter(Boolean).join(" · "));
      }
    }
  }

  // richiami per le attività in ritardo (conteggio al momento del calcolo)
  const overdue = tasks.filter((t) => isOverdue(t, now)).length;
  if (overdue > 0) {
    for (const day of [today, addDaysISO(today, 1)]) {
      for (const time of s.notifications.overdueTimes) {
        add(`overdue:${day}:${time}`, parseLocal(`${day}T${time}`), "Attività in ritardo", `Hai ${overdue} ${overdue === 1 ? "attività" : "attività"} in ritardo da gestire`);
      }
    }
  }

  // Morning Briefing e riepilogo settimanale
  if (s.notifications.briefingEnabled) {
    for (const day of [today, addDaysISO(today, 1)]) {
      add(`brief:${day}`, parseLocal(`${day}T${s.notifications.briefingTime}`), "Morning Briefing", "Apri Personal Hub per vedere la giornata");
      if (s.notifications.weeklySummary && parseLocal(day).getDay() === 1) {
        add(`week:${day}`, parseLocal(`${day}T${s.notifications.briefingTime}`), "Nuova settimana", "Apri la revisione settimanale per pianificarla");
      }
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Promemoria espliciti scattati ad app chiusa (ultime 24 ore), da mostrare una volta al riavvio. */
export function missedReminders(tasks: Task[], s: Settings, now = new Date()): { task: Task; reminderId: string; at: Date }[] {
  const out: { task: Task; reminderId: string; at: Date }[] = [];
  for (const t of tasks) {
    if (!isOpen(t)) continue;
    for (const r of t.reminders) {
      if (r.firedAt) continue;
      const d = reminderTime(t, r, s);
      if (d && d.getTime() < now.getTime() - 60_000 && d.getTime() > now.getTime() - 24 * 3600_000) out.push({ task: t, reminderId: r.id, at: d });
    }
  }
  return out;
}

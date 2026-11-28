import { addDaysISO, datePart, diffDays, hasTime, minutesBetween, parseLocal, rangeDays, timeToMin, todayISO } from "./dates";
import { occurrencesBetween } from "./recurrence";
import type { HubEvent, ISODate, Project, Settings, Task } from "./types";

export const DEFAULT_TASK_MIN = 30;

export function isOpen(t: Task): boolean {
  return t.status !== "done" && t.status !== "cancelled";
}

export function dueDay(t: Task): ISODate | undefined {
  return t.due ? datePart(t.due) : undefined;
}

export function isOverdue(t: Task, now: Date = new Date()): boolean {
  if (!isOpen(t) || !t.due) return false;
  if (hasTime(t.due)) return parseLocal(t.due).getTime() < now.getTime();
  return datePart(t.due) < todayISO(now);
}

export function daysOverdue(t: Task, now: Date = new Date()): number {
  if (!isOverdue(t, now) || !t.due) return 0;
  return Math.max(0, diffDays(todayISO(now), datePart(t.due)));
}

export function isDueOn(t: Task, iso: ISODate): boolean {
  return !!t.due && datePart(t.due) === iso;
}

export function isPlannedOn(t: Task, iso: ISODate): boolean {
  return !!t.plannedStart && datePart(t.plannedStart) === iso;
}

export function followUpDue(t: Task, today: ISODate): boolean {
  return t.status === "waiting" && !!t.waiting?.followUp && t.waiting.followUp <= today;
}

export function taskMinutes(t: Task): number {
  if (t.plannedStart && t.plannedEnd) return Math.max(15, minutesBetween(t.plannedStart, t.plannedEnd));
  return t.estimate ?? DEFAULT_TASK_MIN;
}

export interface FocusEntry {
  task: Task;
  score: number;
  reasons: string[];
}

export function focusScore(t: Task, now: Date = new Date(), projects: Record<string, Project> = {}): FocusEntry {
  const today = todayISO(now);
  const reasons: string[] = [];
  let score = 0;
  if (!isOpen(t)) return { task: t, score: 0, reasons };
  if (isOverdue(t, now)) {
    const d = daysOverdue(t, now);
    score += Math.min(80, 50 + 3 * d);
    reasons.push(d > 0 ? `in ritardo di ${d} ${d === 1 ? "giorno" : "giorni"}` : "scaduta oggi");
  } else if (t.due) {
    const d = diffDays(datePart(t.due), today);
    if (d === 0) {
      score += 40;
      reasons.push("scade oggi");
    } else if (d > 0 && d <= 3) {
      score += 20;
      reasons.push(d === 1 ? "scade domani" : `scade tra ${d} giorni`);
    }
  }
  if (isPlannedOn(t, today)) {
    score += 35;
    reasons.push(`pianificata alle ${t.plannedStart!.slice(11, 16)}`);
  }
  if (t.start && t.start <= today && !t.due) {
    score += 5;
  }
  if (followUpDue(t, today)) {
    score += 25;
    reasons.push(`sollecitare ${t.waiting!.who}`);
  }
  if (score > 0 || t.priority >= 3) {
    score += [0, 0, 10, 20, 30][t.priority];
    if (t.priority === 4) reasons.push("urgente");
    else if (t.priority === 3 && reasons.length === 0) reasons.push("priorità alta");
  }
  if (t.projectId) {
    const p = projects[t.projectId];
    const m = p?.milestones.find((ms) => ms.id === t.milestoneId);
    if (m?.date && !m.doneAt) {
      const d = diffDays(m.date, today);
      if (d >= 0 && d <= 7) {
        score += 10;
        reasons.push(`milestone «${m.title}» tra ${d} giorni`);
      }
    }
  }
  if (t.snoozeCount >= 3 && score > 0) {
    score += 10;
    reasons.push(`rinviata ${t.snoozeCount} volte`);
  }
  if (t.status === "waiting" && !followUpDue(t, today)) score = 0;
  return { task: t, score, reasons };
}

export interface FocusResult {
  entries: FocusEntry[];
  /** Attività rilevanti ma escluse per capacità. */
  overflow: FocusEntry[];
  freeMin: number;
  plannedMin: number;
}

export function eventOccurrencesOn(events: HubEvent[], iso: ISODate): { event: HubEvent; start: string; end: string }[] {
  const out: { event: HubEvent; start: string; end: string }[] = [];
  for (const e of events) {
    const first = datePart(e.start);
    const dates = occurrencesBetween(e.recurrence, first, iso, iso);
    for (const d of dates) {
      const durDays = diffDays(datePart(e.end), first);
      const start = d + e.start.slice(10);
      const end = addDaysISO(d, durDays) + e.end.slice(10);
      out.push({ event: e, start, end });
    }
    // eventi su più giorni iniziati prima
    if (!e.recurrence && first < iso && datePart(e.end) >= iso) out.push({ event: e, start: e.start, end: e.end });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export function eventMinutesOn(events: HubEvent[], iso: ISODate): number {
  return eventOccurrencesOn(events, iso)
    .filter((o) => !o.event.allDay)
    .reduce((sum, o) => {
      const s = datePart(o.start) < iso ? `${iso}T00:00` : o.start;
      const e = datePart(o.end) > iso ? `${iso}T23:59` : o.end;
      return sum + Math.max(0, minutesBetween(s, e));
    }, 0);
}

export function capacityOn(settings: Settings, iso: ISODate): number {
  const wd = parseLocal(iso).getDay();
  return settings.workDays.includes(wd) ? settings.dailyCapacityMin : Math.round(settings.dailyCapacityMin / 4);
}

export function computeFocus(tasks: Task[], events: HubEvent[], settings: Settings, projects: Record<string, Project>, now: Date = new Date()): FocusResult {
  const today = todayISO(now);
  const scored = tasks
    .filter(isOpen)
    .map((t) => focusScore(t, now, projects))
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score || (a.task.due ?? "9").localeCompare(b.task.due ?? "9"));
  const eventsMin = eventMinutesOn(events, today);
  // capacità residua della giornata: se siamo già dentro l'orario lavorativo, conta solo il tempo rimasto
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const endMin = timeToMin(settings.workEnd);
  const startMin = timeToMin(settings.workStart);
  const capacity = capacityOn(settings, today);
  const remainingWindow = nowMin <= startMin ? capacity : Math.max(0, Math.min(capacity, endMin - nowMin));
  const freeMin = Math.max(0, remainingWindow - eventsMin);
  const entries: FocusEntry[] = [];
  const overflow: FocusEntry[] = [];
  let used = 0;
  for (const e of scored) {
    const mins = taskMinutes(e.task);
    // ciò che è in ritardo, scade o è pianificato oggi resta sempre visibile
    const mustDo = e.score >= 35;
    if (mustDo || used + mins <= freeMin || entries.length < 3) {
      entries.push(e);
      used += mins;
    } else overflow.push(e);
  }
  return { entries, overflow, freeMin, plannedMin: used };
}

export interface DayLoad {
  date: ISODate;
  eventsMin: number;
  tasksMin: number;
  capacity: number;
  count: number;
  overloaded: boolean;
}

export function dayLoad(tasks: Task[], events: HubEvent[], settings: Settings, iso: ISODate): DayLoad {
  const eventsMin = eventMinutesOn(events, iso);
  let tasksMin = 0;
  let count = 0;
  for (const t of tasks) {
    if (!isOpen(t)) continue;
    if (isPlannedOn(t, iso) || (!t.plannedStart && isDueOn(t, iso))) {
      tasksMin += taskMinutes(t);
      count++;
    }
  }
  const capacity = capacityOn(settings, iso);
  return { date: iso, eventsMin, tasksMin, capacity, count, overloaded: eventsMin + tasksMin > capacity };
}

export function weekLoad(tasks: Task[], events: HubEvent[], settings: Settings, from: ISODate, days = 7): DayLoad[] {
  return rangeDays(from, days).map((d) => dayLoad(tasks, events, settings, d));
}

export interface TimedItem {
  kind: "event" | "task";
  id: string;
  title: string;
  start: string;
  end: string;
}

/** Elementi con orario che si sovrappongono nello stesso giorno. */
export function overlapsOn(tasks: Task[], events: HubEvent[], iso: ISODate): [TimedItem, TimedItem][] {
  const items: TimedItem[] = [
    ...eventOccurrencesOn(events, iso)
      .filter((o) => !o.event.allDay)
      .map((o) => ({ kind: "event" as const, id: o.event.id, title: o.event.title, start: o.start, end: o.end })),
    ...tasks
      .filter((t) => isOpen(t) && isPlannedOn(t, iso) && t.plannedEnd)
      .map((t) => ({ kind: "task" as const, id: t.id, title: t.title, start: t.plannedStart!, end: t.plannedEnd! })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  const out: [TimedItem, TimedItem][] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (items[j].start >= items[i].end) break;
      out.push([items[i], items[j]]);
    }
  }
  return out;
}

export function projectProgress(p: Project, tasks: Task[]): { done: number; total: number; pct: number } {
  const own = tasks.filter((t) => t.projectId === p.id && t.status !== "cancelled");
  const total = own.reduce((s, t) => s + (t.estimate ?? 1), 0);
  const done = own.filter((t) => t.status === "done").reduce((s, t) => s + (t.estimate ?? 1), 0);
  const count = own.length;
  const doneCount = own.filter((t) => t.status === "done").length;
  return { done: doneCount, total: count, pct: total ? Math.round((done / total) * 100) : p.status === "done" ? 100 : 0 };
}

export function nextEvent(events: HubEvent[], now: Date = new Date()): { event: HubEvent; start: string; end: string } | undefined {
  const today = todayISO(now);
  for (let i = 0; i < 14; i++) {
    const d = addDaysISO(today, i);
    const occ = eventOccurrencesOn(events, d).find((o) => !o.event.allDay && parseLocal(o.end).getTime() > now.getTime() && datePart(o.start) === d);
    if (occ) return occ;
  }
  return undefined;
}

export const PRIORITY_LABEL = ["Nessuna", "Bassa", "Media", "Alta", "Urgente"];
export const STATUS_LABEL: Record<Task["status"], string> = {
  todo: "Da fare",
  doing: "In corso",
  waiting: "In attesa",
  done: "Completata",
  cancelled: "Annullata",
};
export const PROJECT_STATUS_LABEL: Record<Project["status"], string> = {
  planned: "Pianificato",
  active: "Attivo",
  paused: "In pausa",
  done: "Completato",
  archived: "Archiviato",
};

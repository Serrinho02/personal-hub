import { addDaysISO, datePart, diffDays, parseLocal, todayISO } from "./dates";
import { dayLoad, isOpen, isOverdue } from "./selectors";
import type { HubEvent, ISODate, Project, Settings, Task } from "./types";

function daysSince(iso: string, today: ISODate): number {
  return diffDays(today, datePart(iso));
}

/** Attività aperte, senza data, non toccate da `staleDays` giorni. */
export function forgottenTasks(tasks: Task[], settings: Settings, now = new Date()): Task[] {
  const today = todayISO(now);
  return tasks
    .filter((t) => isOpen(t) && !t.due && !t.plannedStart && t.status !== "waiting" && daysSince(t.updatedAt, today) >= settings.staleDays)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
}

/** Attività rinviate molte volte. */
export function procrastinated(tasks: Task[]): Task[] {
  return tasks.filter((t) => isOpen(t) && t.snoozeCount >= 3).sort((a, b) => b.snoozeCount - a.snoozeCount);
}

export interface InactiveProject {
  project: Project;
  idleDays: number;
  openTasks: number;
}

/** Progetti attivi senza movimento da `staleDays` giorni. */
export function inactiveProjects(projects: Project[], tasks: Task[], settings: Settings, now = new Date()): InactiveProject[] {
  const today = todayISO(now);
  const out: InactiveProject[] = [];
  for (const p of projects) {
    if (p.status !== "active") continue;
    const own = tasks.filter((t) => t.projectId === p.id);
    const last = [p.updatedAt, ...own.map((t) => t.updatedAt), ...own.map((t) => t.completedAt ?? "")].filter(Boolean).sort().pop()!;
    const idle = daysSince(last, today);
    if (idle >= settings.staleDays) out.push({ project: p, idleDays: idle, openTasks: own.filter(isOpen).length });
  }
  return out.sort((a, b) => b.idleDays - a.idleDays);
}

function normTitle(s: string): string[] {
  const stop = new Set(["il", "lo", "la", "i", "gli", "le", "un", "una", "di", "a", "da", "in", "con", "su", "per", "e", "del", "della", "al", "alla"]);
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !stop.has(w));
}

/** Coppie di attività aperte con titoli quasi uguali. */
export function duplicateTasks(tasks: Task[]): [Task, Task][] {
  const open = tasks.filter(isOpen).map((t) => ({ t, words: new Set(normTitle(t.title)) }));
  const out: [Task, Task][] = [];
  for (let i = 0; i < open.length; i++) {
    for (let j = i + 1; j < open.length; j++) {
      const a = open[i].words;
      const b = open[j].words;
      if (a.size === 0 || b.size === 0) continue;
      let inter = 0;
      for (const w of a) if (b.has(w)) inter++;
      const jaccard = inter / (a.size + b.size - inter);
      if (jaccard >= 0.8) out.push([open[i].t, open[j].t]);
    }
  }
  return out;
}

/** Giorno lavorativo più scarico nei prossimi `horizon` giorni (oggi escluso se sovraccarico). */
export function suggestDate(tasks: Task[], events: HubEvent[], settings: Settings, now = new Date(), horizon = 7): ISODate {
  const today = todayISO(now);
  let best: { date: ISODate; load: number } | undefined;
  for (let i = 0; i <= horizon; i++) {
    const d = addDaysISO(today, i);
    if (!settings.workDays.includes(parseLocal(d).getDay())) continue;
    const l = dayLoad(tasks, events, settings, d);
    const load = (l.eventsMin + l.tasksMin) / Math.max(1, l.capacity);
    if (i === 0 && (load >= 0.8 || now.getHours() >= 17)) continue;
    if (!best || load < best.load - 0.05) best = { date: d, load };
  }
  return best?.date ?? addDaysISO(today, 1);
}

/** Proposte di ripianificazione per le attività in ritardo, distribuite sui giorni più scarichi. */
export function rescheduleSuggestions(tasks: Task[], events: HubEvent[], settings: Settings, now = new Date()): { task: Task; date: ISODate }[] {
  const overdue = tasks.filter((t) => isOverdue(t, now)).sort((a, b) => b.priority - a.priority);
  const simulated = tasks.map((t) => ({ ...t }));
  const out: { task: Task; date: ISODate }[] = [];
  for (const t of overdue) {
    const date = suggestDate(simulated, events, settings, now);
    out.push({ task: t, date });
    const s = simulated.find((x) => x.id === t.id);
    if (s) s.due = date;
  }
  return out;
}

export function overloadedDays(tasks: Task[], events: HubEvent[], settings: Settings, now = new Date(), days = 7) {
  const today = todayISO(now);
  const out = [];
  for (let i = 0; i < days; i++) {
    const l = dayLoad(tasks, events, settings, addDaysISO(today, i));
    if (l.overloaded) out.push(l);
  }
  return out;
}

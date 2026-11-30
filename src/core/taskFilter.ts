/** Filtri della lista attività: quando, progetti (più di uno) e priorità (più di una). */
import { datePart } from "./dates";
import type { Priority, Task } from "./types";

export type When = "all" | "today" | "nodate";
/** "" = senza progetto */
export interface TaskFilter {
  when: When;
  projects: string[];
  priorities: Priority[];
}

export const EMPTY_FILTER: TaskFilter = { when: "all", projects: [], priorities: [] };

export function matchWhen(t: Task, when: When, today: string): boolean {
  if (when === "today") return !!t.due && datePart(t.due) <= today;
  if (when === "nodate") return !t.due;
  return true;
}
export const matchProjects = (t: Task, projects: string[]) => !projects.length || projects.includes(t.projectId ?? "");
export const matchPriorities = (t: Task, priorities: Priority[]) => !priorities.length || priorities.includes(t.priority);

export function applyFilter(tasks: Task[], f: TaskFilter, today: string): Task[] {
  return tasks.filter((t) => matchWhen(t, f.when, today) && matchProjects(t, f.projects) && matchPriorities(t, f.priorities));
}

export const toggle = <T>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export const isFiltered = (f: TaskFilter) => f.when !== "all" || f.projects.length > 0 || f.priorities.length > 0;

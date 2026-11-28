import { addDaysISO, datePart, diffDays, rangeDays, todayISO } from "./dates";
import type { Category, ISODate, Task } from "./types";

export interface Stats {
  perDay: { date: ISODate; done: number; created: number }[];
  completed30: number;
  created30: number;
  onTimePct: number | null;
  lateCount: number;
  avgDelayDays: number | null;
  streak: number;
  byCategory: { name: string; color: string; count: number }[];
  byWeekday: number[];
  openCount: number;
}

export function computeStats(tasks: Task[], categories: Category[], now = new Date(), days = 30): Stats {
  const today = todayISO(now);
  const from = addDaysISO(today, -(days - 1));
  const range = rangeDays(from, days);
  const doneByDay = new Map<string, number>();
  const createdByDay = new Map<string, number>();
  let onTime = 0;
  let withDue = 0;
  let delaySum = 0;
  let lateCount = 0;
  const byCat = new Map<string, number>();
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  for (const t of tasks) {
    const created = datePart(t.createdAt);
    if (created >= from) createdByDay.set(created, (createdByDay.get(created) ?? 0) + 1);
    if (t.status !== "done" || !t.completedAt) continue;
    const done = datePart(t.completedAt);
    if (done < from) continue;
    doneByDay.set(done, (doneByDay.get(done) ?? 0) + 1);
    byWeekday[new Date(done + "T12:00").getDay()]++;
    const key = t.categoryId ?? "";
    byCat.set(key, (byCat.get(key) ?? 0) + 1);
    if (t.due) {
      withDue++;
      const delay = diffDays(done, datePart(t.due));
      if (delay <= 0) onTime++;
      else {
        lateCount++;
        delaySum += delay;
      }
    }
  }
  let streak = 0;
  for (let d = today; (doneByDay.get(d) ?? 0) > 0; d = addDaysISO(d, -1)) streak++;
  // se oggi non è ancora stato completato nulla la serie parte da ieri
  if (streak === 0) for (let d = addDaysISO(today, -1); (doneByDay.get(d) ?? 0) > 0; d = addDaysISO(d, -1)) streak++;
  const catList = [...byCat.entries()]
    .map(([id, count]) => {
      const c = categories.find((x) => x.id === id);
      return { name: c?.name ?? "Senza categoria", color: c?.color ?? "#94a3b8", count };
    })
    .sort((a, b) => b.count - a.count);
  return {
    perDay: range.map((d) => ({ date: d, done: doneByDay.get(d) ?? 0, created: createdByDay.get(d) ?? 0 })),
    completed30: [...doneByDay.values()].reduce((a, b) => a + b, 0),
    created30: [...createdByDay.values()].reduce((a, b) => a + b, 0),
    onTimePct: withDue ? Math.round((onTime / withDue) * 100) : null,
    lateCount,
    avgDelayDays: lateCount ? Math.round((delaySum / lateCount) * 10) / 10 : null,
    streak,
    byCategory: catList,
    byWeekday,
    openCount: tasks.filter((t) => t.status !== "done" && t.status !== "cancelled").length,
  };
}

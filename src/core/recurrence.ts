import { addMonths, addYears, getDaysInMonth } from "date-fns";
import { addDaysISO, diffDays, parseLocal, startOfWeekISO, toISODate, weekdayOf, WEEKDAYS_SHORT } from "./dates";
import type { ISODate, Recurrence } from "./types";

function addMonthsClamped(iso: ISODate, months: number, dayOfMonth: number): ISODate {
  const d = addMonths(parseLocal(iso.slice(0, 8) + "01"), months);
  const day = Math.min(dayOfMonth, getDaysInMonth(d));
  return toISODate(new Date(d.getFullYear(), d.getMonth(), day));
}

/** Data successiva a `base` (esclusa) secondo la regola. `anchorDay` = giorno del mese originale. */
export function stepOnce(rec: Recurrence, base: ISODate, anchorDay?: number): ISODate {
  const interval = Math.max(1, rec.interval || 1);
  switch (rec.freq) {
    case "daily":
      return addDaysISO(base, interval);
    case "weekly": {
      const days = (rec.weekdays ?? []).filter((d) => d >= 0 && d <= 6);
      if (days.length === 0) return addDaysISO(base, 7 * interval);
      const baseWeek = startOfWeekISO(base);
      for (let i = 1; i <= 7 * interval + 7; i++) {
        const d = addDaysISO(base, i);
        const weekIndex = Math.round(diffDays(startOfWeekISO(d), baseWeek) / 7);
        if (weekIndex % interval === 0 && days.includes(weekdayOf(d))) return d;
      }
      return addDaysISO(base, 7 * interval);
    }
    case "monthly":
      return addMonthsClamped(base, interval, anchorDay ?? parseLocal(base).getDate());
    case "yearly": {
      const d = parseLocal(base);
      const next = addYears(new Date(d.getFullYear(), d.getMonth(), 1), interval);
      const day = Math.min(anchorDay ?? d.getDate(), getDaysInMonth(next));
      return toISODate(new Date(next.getFullYear(), next.getMonth(), day));
    }
  }
}

/**
 * Prossima occorrenza di un'attività ricorrente al completamento.
 * fixed: dalla scadenza corrente, saltando le occorrenze già passate.
 * afterDone: dalla data di completamento.
 */
export function nextOccurrence(rec: Recurrence, currentDue: ISODate, completedOn: ISODate): ISODate {
  const anchorDay = parseLocal(currentDue).getDate();
  if (rec.mode === "afterDone") return stepOnce(rec, completedOn, parseLocal(completedOn).getDate());
  let next = stepOnce(rec, currentDue, anchorDay);
  let guard = 0;
  while (next <= completedOn && guard++ < 1000) next = stepOnce(rec, next, anchorDay);
  return next;
}

/** Occorrenze (date) di una serie che parte da `first`, comprese tra from e to inclusi. */
export function occurrencesBetween(rec: Recurrence | undefined, first: ISODate, from: ISODate, to: ISODate): ISODate[] {
  if (!rec) return first >= from && first <= to ? [first] : [];
  const out: ISODate[] = [];
  const anchorDay = parseLocal(first).getDate();
  let d = first;
  let guard = 0;
  // la prima data conta solo se rispetta la regola settimanale (o se non ci sono giorni impostati)
  const firstValid = rec.freq !== "weekly" || !rec.weekdays?.length || rec.weekdays.includes(weekdayOf(first));
  if (!firstValid) d = stepOnce(rec, first, anchorDay);
  while (d <= to && guard++ < 2000) {
    if (d >= from) out.push(d);
    d = stepOnce(rec, d, anchorDay);
  }
  return out;
}

export function describeRecurrence(rec?: Recurrence): string {
  if (!rec) return "";
  const n = Math.max(1, rec.interval || 1);
  let base = "";
  switch (rec.freq) {
    case "daily":
      base = n === 1 ? "Ogni giorno" : `Ogni ${n} giorni`;
      break;
    case "weekly":
      base = n === 1 ? "Ogni settimana" : `Ogni ${n} settimane`;
      if (rec.weekdays?.length) {
        const order = [1, 2, 3, 4, 5, 6, 0];
        base += ` (${order.filter((d) => rec.weekdays!.includes(d)).map((d) => WEEKDAYS_SHORT[d]).join(", ")})`;
      }
      break;
    case "monthly":
      base = n === 1 ? "Ogni mese" : `Ogni ${n} mesi`;
      break;
    case "yearly":
      base = n === 1 ? "Ogni anno" : `Ogni ${n} anni`;
      break;
  }
  return rec.mode === "afterDone" ? `${base} dopo il completamento` : base;
}

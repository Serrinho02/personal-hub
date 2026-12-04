import { addDays, differenceInCalendarDays, format, parse } from "date-fns";
import { it } from "date-fns/locale";
import type { ISODate, LocalDateTime } from "./types";

export const WEEKDAYS_SHORT = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
export const WEEKDAYS_LONG = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
export const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toLocalDT(d: Date): LocalDateTime {
  return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function nowLocal(): string {
  const d = new Date();
  return `${toLocalDT(d)}:${pad(d.getSeconds())}`;
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}

/** Converte "YYYY-MM-DD" o "YYYY-MM-DDTHH:mm[:ss]" in Date locale. */
export function parseLocal(s: string): Date {
  const [d, t] = s.split("T");
  const [y, m, day] = d.split("-").map(Number);
  if (!t) return new Date(y, m - 1, day);
  const [hh, mm, ss] = t.split(":").map(Number);
  return new Date(y, m - 1, day, hh || 0, mm || 0, ss || 0);
}

export function hasTime(s?: string): boolean {
  return !!s && s.includes("T");
}

export function datePart(s: string): ISODate {
  return s.slice(0, 10);
}

export function timePart(s?: string): string | undefined {
  return s && s.includes("T") ? s.slice(11, 16) : undefined;
}

export function addDaysISO(iso: ISODate, n: number): ISODate {
  return toISODate(addDays(parseLocal(iso), n));
}

export function diffDays(a: ISODate, b: ISODate): number {
  return differenceInCalendarDays(parseLocal(a), parseLocal(b));
}

export function minutesBetween(a: LocalDateTime, b: LocalDateTime): number {
  return Math.round((parseLocal(b).getTime() - parseLocal(a).getTime()) / 60000);
}

export function addMinutesDT(dt: LocalDateTime, min: number): LocalDateTime {
  return toLocalDT(new Date(parseLocal(dt).getTime() + min * 60000));
}

export function timeToMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minToTime(min: number): string {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)));
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Inizio settimana (lunedì). */
export function startOfWeekISO(iso: ISODate): ISODate {
  const d = parseLocal(iso);
  const dow = (d.getDay() + 6) % 7;
  return toISODate(addDays(d, -dow));
}

export function weekdayOf(iso: ISODate): number {
  return parseLocal(iso).getDay();
}

/** Etichetta relativa: Oggi, Domani, Ieri, lun 4 dic (anno se diverso). */
export function relativeDay(iso: ISODate, today: ISODate = todayISO()): string {
  const d = diffDays(iso, today);
  if (d === 0) return "Oggi";
  if (d === 1) return "Domani";
  if (d === -1) return "Ieri";
  const date = parseLocal(iso);
  const sameYear = date.getFullYear() === parseLocal(today).getFullYear();
  const s = d > 1 && d < 7 ? format(date, "EEEE", { locale: it }) : format(date, sameYear ? "EEE d MMM" : "d MMM yyyy", { locale: it });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatWhen(s: string, today: ISODate = todayISO()): string {
  const rel = relativeDay(datePart(s), today);
  const t = timePart(s);
  return t ? `${rel} ${t}` : rel;
}

export function formatLong(iso: ISODate): string {
  return format(parseLocal(iso), "EEEE d MMMM yyyy", { locale: it });
}

export function formatDayHeader(iso: ISODate): string {
  return format(parseLocal(iso), "EEE d", { locale: it });
}

export function formatMonth(iso: ISODate): string {
  return format(parseLocal(iso), "MMMM yyyy", { locale: it });
}

export function formatShort(iso: ISODate): string {
  return format(parseLocal(iso), "d MMM", { locale: it });
}

export function isValidISODate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parse(s, "yyyy-MM-dd", new Date());
  return !Number.isNaN(d.getTime()) && toISODate(d) === s;
}

export function rangeDays(from: ISODate, count: number): ISODate[] {
  return Array.from({ length: count }, (_, i) => addDaysISO(from, i));
}

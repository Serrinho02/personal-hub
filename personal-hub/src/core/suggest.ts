/** Suggerimenti del campo "nuova attività": # progetti, ! e - per quando (e priorità). */
import type { Priority } from "./types";

export type TriggerChar = "#" | "!" | "-";

export interface Trigger {
  char: TriggerChar;
  /** posizione del carattere speciale nel testo */
  start: number;
  /** testo digitato dopo il carattere, fino al cursore */
  query: string;
}

/**
 * Riconosce un suggerimento in corso: il carattere deve stare a inizio parola
 * (così "FW-01" o "ciao!" non aprono nulla).
 */
export function detectTrigger(text: string, caret: number): Trigger | null {
  const before = text.slice(0, caret);
  const m = /(^|\s)([#!-])([^\s#!]*)$/.exec(before);
  if (!m) return null;
  const char = m[2] as TriggerChar;
  // "-" seguito da spazio è un trattino nel testo, non un comando
  if (char === "-" && /^-/.test(m[3])) return null;
  return { char, start: before.length - m[3].length - 1, query: m[3] };
}

/** Toglie dal testo il comando completato (carattere + parola digitata). */
export function removeTrigger(text: string, t: Trigger): string {
  const end = t.start + 1 + t.query.length;
  return (text.slice(0, t.start) + text.slice(end)).replace(/\s{2,}/g, " ").replace(/^\s+/, "");
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (d: Date, h: number, m = 0) => `${iso(d)}T${pad(h)}:${pad(m)}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const WEEKDAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

export interface TimingOption {
  id: string;
  label: string;
  /** scadenza: data (YYYY-MM-DD) o data e ora (YYYY-MM-DDTHH:mm) */
  due: string;
  /** parole per la ricerca */
  keys: string;
}

/** Scelte rapide per quando ricevere il promemoria, calcolate rispetto ad adesso. */
export function timingOptions(now: Date): TimingOption[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const h = now.getHours();
  const out: TimingOption[] = [];
  const inOneHour = new Date(now.getTime() + 60 * 60 * 1000);
  // arrotonda ai 5 minuti
  inOneHour.setMinutes(Math.ceil(inOneHour.getMinutes() / 5) * 5, 0, 0);
  out.push({ id: "1h", label: "Tra un'ora", due: at(inOneHour, inOneHour.getHours(), inOneHour.getMinutes()), keys: "tra un ora 1h" });
  if (h < 14) out.push({ id: "pom", label: "Oggi pomeriggio", due: at(today, 15), keys: "oggi pomeriggio" });
  if (h < 18) out.push({ id: "sera", label: "Stasera", due: at(today, 18), keys: "oggi stasera sera" });
  out.push({ id: "oggi", label: "Oggi (senza ora)", due: iso(today), keys: "oggi" });
  out.push({ id: "dom", label: "Domani mattina", due: at(addDays(today, 1), 9), keys: "domani mattina" });
  out.push({ id: "dompom", label: "Domani pomeriggio", due: at(addDays(today, 1), 15), keys: "domani pomeriggio" });
  out.push({ id: "dopo", label: "Dopodomani", due: at(addDays(today, 2), 9), keys: "dopodomani" });
  const toMonday = ((8 - today.getDay()) % 7) || 7;
  out.push({ id: "lun", label: "Lunedì prossimo", due: at(addDays(today, toMonday), 9), keys: "lunedi lunedì prossima settimana" });
  for (let i = 2; i <= 6; i++) {
    const d = addDays(today, i);
    if (d.getDay() === 0 || d.getDay() === 6 || d.getDay() === 1) continue;
    out.push({ id: `wd${i}`, label: WEEKDAYS[d.getDay()].replace(/^./, (c) => c.toUpperCase()), due: at(d, 9), keys: WEEKDAYS[d.getDay()] });
  }
  out.push({ id: "sett", label: "Tra una settimana", due: at(addDays(today, 7), 9), keys: "tra una settimana 7" });
  out.push({ id: "mese", label: "Tra un mese", due: at(new Date(today.getFullYear(), today.getMonth() + 1, today.getDate()), 9), keys: "tra un mese 30" });
  return out;
}

export const PRIORITY_OPTIONS: { value: Priority; label: string; keys: string }[] = [
  { value: 4, label: "Urgente", keys: "urgente 4 asap" },
  { value: 3, label: "Alta", keys: "alta 3 importante" },
  { value: 2, label: "Media", keys: "media 2" },
  { value: 1, label: "Bassa", keys: "bassa 1" },
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ");

/** Corrispondenza semplice: ogni parola digitata deve essere l'inizio di una parola del testo. */
export function matches(query: string, haystack: string): boolean {
  const q = norm(query).split(/\s+/).filter(Boolean);
  if (!q.length) return true;
  const words = norm(haystack).split(/\s+/).filter(Boolean);
  return q.every((w) => words.some((x) => x.startsWith(w)) || norm(haystack).replace(/\s+/g, "").includes(w));
}

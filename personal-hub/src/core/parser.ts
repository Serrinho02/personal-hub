/**
 * Parser deterministico in italiano per la cattura rapida.
 * Riconosce date, orari, ricorrenze, priorità, progetto, persone, tag e stima,
 * e restituisce il titolo ripulito. Non usa servizi esterni.
 */
import { addDays, addMonths, getDaysInMonth } from "date-fns";
import { MONTHS, toISODate } from "./dates";
import type { Priority, Recurrence } from "./types";

export interface ParseContext {
  today: Date;
  projects: { id: string; name: string; categoryId?: string }[];
  categories: { id: string; name: string }[];
  people: string[];
}

export type TokenKind = "date" | "time" | "recurrence" | "priority" | "project" | "person" | "tag" | "estimate" | "category" | "reminder";

export interface Token {
  kind: TokenKind;
  text: string;
  label: string;
}

export interface ParsedCapture {
  title: string;
  date?: string; // YYYY-MM-DD
  time?: string; // HH:mm
  /** "entro": la data è una scadenza esplicita. */
  deadline: boolean;
  remind: boolean;
  recurrence?: Recurrence;
  priority?: Priority;
  projectId?: string;
  categoryId?: string;
  people: string[];
  tags: string[];
  estimate?: number;
  tokens: Token[];
}

const WEEKDAY_WORDS: [RegExp, number][] = [
  [/domenica/, 0],
  [/luned[iì]/, 1],
  [/marted[iì]/, 2],
  [/mercoled[iì]/, 3],
  [/gioved[iì]/, 4],
  [/venerd[iì]/, 5],
  [/sabato/, 6],
];
const WEEKDAY_RE = "(domenica|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato)";
const MONTH_RE = "(" + MONTHS.join("|") + "|gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic)";

function weekdayIndex(word: string): number {
  const w = word.toLowerCase();
  for (const [re, n] of WEEKDAY_WORDS) if (re.test(w)) return n;
  return -1;
}

function monthIndex(word: string): number {
  const w = word.toLowerCase();
  return MONTHS.findIndex((m) => m === w || m.startsWith(w.slice(0, 3)));
}

function nextWeekday(today: Date, wd: number, allowToday: boolean): Date {
  let diff = (wd - today.getDay() + 7) % 7;
  if (diff === 0 && !allowToday) diff = 7;
  return addDays(today, diff);
}

const pad = (n: number) => String(n).padStart(2, "0");

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** Sostituisce il primo match con spazi (mantiene gli indici) e restituisce il testo trovato. */
function take(state: { text: string }, re: RegExp): RegExpExecArray | null {
  const m = re.exec(state.text);
  if (!m) return null;
  state.text = state.text.slice(0, m.index) + " ".repeat(m[0].length) + state.text.slice(m.index + m[0].length);
  return m;
}

export function parseCapture(input: string, ctx: ParseContext): ParsedCapture {
  const today = new Date(ctx.today.getFullYear(), ctx.today.getMonth(), ctx.today.getDate());
  const state = { text: " " + input.replace(/\s+/g, " ").trim() + " " };
  const out: ParsedCapture = { title: "", deadline: false, remind: false, people: [], tags: [], tokens: [] };
  const tok = (kind: TokenKind, text: string, label: string) => out.tokens.push({ kind, text: text.trim(), label });

  // --- comando iniziale
  const cmd = take(state, /^\s*(ricordami|ricorda(?:mi)?|promemoria:?|rammentami)\b(\s+(di|che))?/i);
  if (cmd) {
    out.remind = true;
    tok("reminder", cmd[0], "Promemoria");
  }

  // --- progetto: "per il progetto X", "progetto X", "#X"
  const projects = [...ctx.projects].sort((a, b) => b.name.length - a.name.length);
  for (const p of projects) {
    const name = p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\s(?:(?:per|del|nel|sul)\\s+(?:il\\s+|lo\\s+|l')?)?progetto\\s+${name}(?=[\\s,.;:!?]|$)`, "i");
    const m = take(state, re);
    if (m) {
      out.projectId = p.id;
      out.categoryId = p.categoryId;
      tok("project", m[0], p.name);
      break;
    }
  }
  // hashtag: progetto, categoria o tag
  let hm: RegExpExecArray | null;
  while ((hm = take(state, /\s#([\p{L}\p{N}_\-/.]+)/u))) {
    const raw = hm[1].replace(/[.]+$/, "");
    const key = normalize(raw.replace(/[-_]/g, " "));
    const project = !out.projectId ? ctx.projects.find((p) => normalize(p.name) === key || normalize(p.name).replace(/\s+/g, "") === key.replace(/\s+/g, "")) : undefined;
    const category = ctx.categories.find((c) => normalize(c.name) === key);
    if (project) {
      out.projectId = project.id;
      out.categoryId = out.categoryId ?? project.categoryId;
      tok("project", hm[0], project.name);
    } else if (category) {
      out.categoryId = category.id;
      tok("category", hm[0], category.name);
    } else {
      out.tags.push(raw);
      tok("tag", hm[0], "#" + raw);
    }
  }

  // --- persone: @Nome
  let pm: RegExpExecArray | null;
  while ((pm = take(state, /\s@([\p{L}\p{N}_.\-]+)/u))) {
    const name = pm[1].replace(/[.]+$/, "");
    out.people.push(name);
    tok("person", pm[0], "@" + name);
  }
  // persone note citate nel testo (senza rimuoverle dal titolo)
  for (const person of ctx.people) {
    if (out.people.some((p) => normalize(p) === normalize(person))) continue;
    const re = new RegExp(`(^|\\s)${person.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[\\s,.;:!?]|$)`, "i");
    if (re.test(state.text)) {
      out.people.push(person);
      tok("person", person, "@" + person);
    }
  }

  // --- priorità
  const pr = take(state, /\s!(urgente|alta|media|bassa|[1-4])(?=\s)/i);
  if (pr) {
    const v = pr[1].toLowerCase();
    const map: Record<string, Priority> = { urgente: 4, "1": 4, alta: 3, "2": 3, media: 2, "3": 2, bassa: 1, "4": 1 };
    out.priority = map[v];
    tok("priority", pr[0], ["", "Bassa", "Media", "Alta", "Urgente"][out.priority]);
  } else {
    const urg = take(state, /\s(urgente|urgentissimo|asap)(?=[\s,.;:!?])/i);
    if (urg) {
      out.priority = 4;
      tok("priority", urg[0], "Urgente");
    } else if (/\s(importante)(?=[\s,.;:!?])/i.test(state.text)) {
      const imp = take(state, /\s(importante)(?=[\s,.;:!?])/i)!;
      out.priority = 3;
      tok("priority", imp[0], "Alta");
    }
  }

  // --- stima: ~30m, ~1h, ~1h30, ~2 ore
  const est = take(state, /\s~\s?(\d+(?:[.,]\d+)?)\s?(h|ore|ora|m|min|minuti)?(\d{2})?(?=\s)/i);
  if (est) {
    const n = parseFloat(est[1].replace(",", "."));
    const unit = (est[2] || "m").toLowerCase();
    let minutes = unit.startsWith("h") || unit.startsWith("or") ? Math.round(n * 60) : Math.round(n);
    if (est[3]) minutes += parseInt(est[3], 10);
    if (minutes > 0) {
      out.estimate = minutes;
      tok("estimate", est[0], minutes >= 60 ? `${Math.floor(minutes / 60)}h${minutes % 60 ? pad(minutes % 60) : ""}` : `${minutes} min`);
    }
  }

  // --- ricorrenza
  const recDays = take(state, new RegExp(`\\s(?:ogni|tutti\\s+i|tutte\\s+le)\\s+${WEEKDAY_RE}((?:\\s*(?:,|e)\\s*${WEEKDAY_RE})*)`, "i"));
  if (recDays) {
    const words = recDays[0].match(new RegExp(WEEKDAY_RE, "gi")) ?? [];
    const days = [...new Set(words.map(weekdayIndex))].filter((d) => d >= 0);
    out.recurrence = { freq: "weekly", interval: 1, weekdays: days, mode: "fixed" };
    tok("recurrence", recDays[0], "Ogni " + words.join(", "));
  } else {
    const rec = take(state, /\s(?:ogni|tutti\s+i|tutte\s+le)\s+(?:(\d+)\s+)?(giorni?|settimane?|mesi?|mese|anni?|anno)(?=\s)/i);
    if (rec) {
      const n = rec[1] ? parseInt(rec[1], 10) : 1;
      const u = rec[2].toLowerCase();
      const freq: Recurrence["freq"] = u.startsWith("giorn") ? "daily" : u.startsWith("settiman") ? "weekly" : u.startsWith("mes") ? "monthly" : "yearly";
      out.recurrence = { freq, interval: n, mode: "fixed" };
      tok("recurrence", rec[0], rec[0].trim().replace(/^\w/, (c) => c.toUpperCase()));
    }
  }

  // --- orario
  let hour: number | undefined;
  let minute = 0;
  const tm = take(state, /\s(?:alle|ore|h|verso\s+le|dalle)\s+(\d{1,2})(?:[:.](\d{2}))?(\s+(?:di\s+sera|di\s+pomeriggio|del\s+pomeriggio|della\s+sera|di\s+mattina|del\s+mattino))?(?=[\s,.;:!?])/i);
  if (tm) {
    hour = parseInt(tm[1], 10);
    minute = tm[2] ? parseInt(tm[2], 10) : 0;
    const part = (tm[3] || "").toLowerCase();
    if ((part.includes("sera") || part.includes("pomeriggio")) && hour < 12) hour += 12;
    tok("time", tm[0], `${pad(hour)}:${pad(minute)}`);
  } else {
    const bare = take(state, /\s(\d{1,2})[:.](\d{2})(?=[\s,.;:!?])/);
    if (bare && parseInt(bare[1], 10) < 24 && parseInt(bare[2], 10) < 60) {
      hour = parseInt(bare[1], 10);
      minute = parseInt(bare[2], 10);
      tok("time", bare[0], `${pad(hour)}:${pad(minute)}`);
    } else {
      const noon = take(state, /\s(?:a\s+)?(mezzogiorno|mezzanotte)(?=[\s,.;:!?])/i);
      if (noon) {
        hour = noon[1].toLowerCase() === "mezzogiorno" ? 12 : 0;
        tok("time", noon[0], noon[1].toLowerCase() === "mezzogiorno" ? "12:00" : "00:00");
      }
    }
  }
  if (hour !== undefined && (hour > 23 || minute > 59)) {
    hour = undefined;
    out.tokens = out.tokens.filter((t) => t.kind !== "time");
  }

  // --- data
  let date: Date | undefined;
  const entro = /\s(entro|scadenza|per)\s+$/i;
  const setDate = (m: RegExpExecArray, d: Date, label?: string) => {
    date = d;
    // "entro venerdì" = scadenza esplicita; rimuove anche la preposizione
    const before = state.text.slice(0, m.index + 1);
    const pre = /\s(entro|scadenza|entro\s+il|entro\s+la|per\s+il)\s*$/i.exec(before);
    if (pre) {
      out.deadline = true;
      state.text = state.text.slice(0, pre.index) + " ".repeat(before.length - pre.index) + state.text.slice(before.length);
    } else if (entro.test(before)) out.deadline = true;
    tok("date", (pre ? pre[0] : "") + m[0], label ?? toISODate(d));
  };

  let m: RegExpExecArray | null;
  if ((m = take(state, /\s(oggi|stamattina|stasera|stanotte|stamani)(?=[\s,.;:!?])/i))) {
    setDate(m, today, "Oggi");
    const w = m[1].toLowerCase();
    if (hour === undefined && w === "stasera") {
      hour = 20;
      tok("time", "", "20:00");
    }
  } else if ((m = take(state, /\s(dopodomani)(?=[\s,.;:!?])/i))) setDate(m, addDays(today, 2), "Dopodomani");
  else if ((m = take(state, /\s(domani)(?:\s+(mattina|pomeriggio|sera))?(?=[\s,.;:!?])/i))) {
    setDate(m, addDays(today, 1), "Domani");
    if (hour === undefined && m[2]) {
      hour = m[2].toLowerCase() === "mattina" ? 9 : m[2].toLowerCase() === "pomeriggio" ? 15 : 20;
      tok("time", "", `${pad(hour)}:00`);
    }
  } else if ((m = take(state, new RegExp(`\\s(?:(prossimo|questo)\\s+)?${WEEKDAY_RE}(\\s+prossimo)?(?=[\\s,.;:!?])`, "i")))) {
    const wd = weekdayIndex(m[2]);
    const next = m[1]?.toLowerCase() === "prossimo" || !!m[3];
    let d = m[1]?.toLowerCase() === "questo" ? nextWeekday(today, wd, true) : nextWeekday(today, wd, false);
    // "venerdì prossimo" = il venerdì della settimana prossima
    if (next) {
      const mondayThisWeek = addDays(today, -((today.getDay() + 6) % 7));
      if ((d.getTime() - mondayThisWeek.getTime()) / 86400000 < 7) d = addDays(d, 7);
    }
    setDate(m, d);
  } else if ((m = take(state, /\s(?:tra|fra)\s+(\d+|un|una|due|tre|quattro|cinque|sei|sette|otto|dieci)\s+(giorni|giorno|settimane|settimana|mesi|mese)(?=[\s,.;:!?])/i))) {
    const words: Record<string, number> = { un: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, dieci: 10 };
    const n = /\d/.test(m[1]) ? parseInt(m[1], 10) : words[m[1].toLowerCase()] ?? 1;
    const u = m[2].toLowerCase();
    const d = u.startsWith("giorn") ? addDays(today, n) : u.startsWith("settiman") ? addDays(today, 7 * n) : addMonths(today, n);
    setDate(m, d);
  } else if ((m = take(state, /\s(?:la\s+)?(prossima\s+settimana|settimana\s+prossima)(?=[\s,.;:!?])/i))) {
    setDate(m, nextWeekday(today, 1, false), "Prossima settimana");
  } else if ((m = take(state, /\s(?:a\s+|per\s+|entro\s+)?(fine\s+mese)(?=[\s,.;:!?])/i))) {
    setDate(m, new Date(today.getFullYear(), today.getMonth(), getDaysInMonth(today)), "Fine mese");
  } else if ((m = take(state, /\s(?:a\s+|per\s+|entro\s+)?(fine\s+settimana|weekend)(?=[\s,.;:!?])/i))) {
    setDate(m, nextWeekday(today, 5, true), "Fine settimana");
  } else if ((m = take(state, /\s(?:il\s+|l')?(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?(?=[\s,.;:!?])/i))) {
    const day = parseInt(m[1], 10);
    const month = parseInt(m[2], 10) - 1;
    let year = m[3] ? parseInt(m[3], 10) : today.getFullYear();
    if (year < 100) year += 2000;
    if (month >= 0 && month < 12 && day >= 1 && day <= 31) {
      let d = new Date(year, month, day);
      if (!m[3] && d < today) d = new Date(year + 1, month, day);
      setDate(m, d);
    }
  } else if ((m = take(state, new RegExp(`\\s(?:il\\s+|l')?(\\d{1,2})\\s+${MONTH_RE}(?:\\s+(\\d{4}))?(?=[\\s,.;:!?])`, "i")))) {
    const day = parseInt(m[1], 10);
    const month = monthIndex(m[2]);
    let year = m[3] ? parseInt(m[3], 10) : today.getFullYear();
    let d = new Date(year, month, day);
    if (!m[3] && d < today) d = new Date(++year, month, day);
    setDate(m, d);
  } else if ((m = take(state, /\s(?:il|entro\s+il)\s+(\d{1,2})(?=[\s,.;:!?])/i))) {
    const day = parseInt(m[1], 10);
    if (day >= 1 && day <= 31) {
      let d = new Date(today.getFullYear(), today.getMonth(), Math.min(day, getDaysInMonth(today)));
      if (d < today) {
        const nm = addMonths(new Date(today.getFullYear(), today.getMonth(), 1), 1);
        d = new Date(nm.getFullYear(), nm.getMonth(), Math.min(day, getDaysInMonth(nm)));
      }
      setDate(m, d);
    }
  }

  // ricorrenza senza data: prima occorrenza
  if (!date && out.recurrence) {
    if (out.recurrence.freq === "weekly" && out.recurrence.weekdays?.length) {
      const candidates = out.recurrence.weekdays.map((wd) => nextWeekday(today, wd, true));
      date = candidates.sort((a, b) => a.getTime() - b.getTime())[0];
    } else date = today;
  }
  // solo orario: oggi, o domani se l'orario è già passato
  if (!date && hour !== undefined) {
    const now = ctx.today;
    const candidate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), hour, minute);
    date = candidate.getTime() < now.getTime() ? addDays(today, 1) : today;
  }

  if (date) out.date = toISODate(date);
  if (hour !== undefined) out.time = `${pad(hour)}:${pad(minute)}`;

  // --- titolo
  let title = state.text.replace(/\s+/g, " ").trim();
  title = title.replace(/^(di|che|da|a|per|entro|il)\s+/i, "");
  title = title.replace(/\s+(di|per|il|la|lo|entro|a|alle|da|del|e|,)$/i, "").replace(/[\s,;:.-]+$/, "");
  title = title.replace(/^[\s,;:.-]+/, "");
  if (title) title = title[0].toUpperCase() + title.slice(1);
  out.title = title;
  return out;
}

/** Scadenza risultante ("YYYY-MM-DD" o "YYYY-MM-DDTHH:mm"). */
export function parsedDue(p: ParsedCapture): string | undefined {
  if (!p.date) return undefined;
  return p.time ? `${p.date}T${p.time}` : p.date;
}

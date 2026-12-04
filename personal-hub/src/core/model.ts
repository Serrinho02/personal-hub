/** Valori predefiniti e normalizzazione dei file letti da disco (tollera file modificati a mano). */
import { nowLocal } from "./dates";
import { newId } from "./ids";
import { DEFAULT_DEVICE_KINDS, normalizeDevice } from "./devices";
import { normalizeSubnet } from "./ipam";
import type { Category, Collection, Diagram, HubEvent, InboxItem, Note, Priority, Project, Settings, Task, PdfAnnotation } from "./types";

const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const optStr = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);
const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const bool = (v: unknown, d = false): boolean => (typeof v === "boolean" ? v : d);
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const strArr = (v: unknown): string[] => arr<unknown>(v).filter((x): x is string => typeof x === "string");
const prio = (v: unknown): Priority => {
  const n = num(v, 0);
  return (n >= 0 && n <= 4 ? Math.round(n) : 0) as Priority;
};

function base(raw: Record<string, unknown>) {
  const now = nowLocal();
  return {
    id: str(raw.id) || newId(),
    rev: num(raw.rev, 1),
    createdAt: str(raw.createdAt, now),
    updatedAt: str(raw.updatedAt, str(raw.createdAt, now)),
  };
}

export function normalizeTask(raw: Record<string, unknown>): Task {
  const statuses = ["todo", "doing", "waiting", "done", "cancelled"];
  const w = raw.waiting as Record<string, unknown> | undefined;
  const r = raw.recurrence as Record<string, unknown> | undefined;
  return {
    ...base(raw),
    title: str(raw.title, "(senza titolo)"),
    notes: str(raw.notes),
    status: (statuses.includes(str(raw.status)) ? raw.status : "todo") as Task["status"],
    priority: prio(raw.priority),
    categoryId: optStr(raw.categoryId),
    projectId: optStr(raw.projectId),
    milestoneId: optStr(raw.milestoneId),
    parentId: optStr(raw.parentId),
    tags: strArr(raw.tags),
    people: strArr(raw.people),
    start: optStr(raw.start),
    due: optStr(raw.due),
    plannedStart: optStr(raw.plannedStart),
    plannedEnd: optStr(raw.plannedEnd),
    estimate: typeof raw.estimate === "number" && raw.estimate > 0 ? raw.estimate : undefined,
    waiting: w && typeof w === "object" && str(w.who) ? { who: str(w.who), since: str(w.since), followUp: optStr(w.followUp) } : undefined,
    recurrence:
      r && typeof r === "object" && ["daily", "weekly", "monthly", "yearly"].includes(str(r.freq))
        ? {
            freq: r.freq as "daily",
            interval: Math.max(1, num(r.interval, 1)),
            weekdays: Array.isArray(r.weekdays) ? (r.weekdays as number[]).filter((n) => typeof n === "number") : undefined,
            mode: r.mode === "afterDone" ? "afterDone" : "fixed",
          }
        : undefined,
    seriesId: optStr(raw.seriesId),
    checklist: arr<Record<string, unknown>>(raw.checklist).map((c) => ({ id: str(c.id) || newId(), text: str(c.text), done: bool(c.done) })),
    reminders: arr<Record<string, unknown>>(raw.reminders).map((x) => ({
      id: str(x.id) || newId(),
      at: optStr(x.at),
      offsetMin: typeof x.offsetMin === "number" ? x.offsetMin : undefined,
      firedAt: optStr(x.firedAt),
    })),
    attachments: arr<Record<string, unknown>>(raw.attachments).map((a) => ({
      id: str(a.id) || newId(),
      name: str(a.name, "allegato"),
      kind: a.kind === "file" ? "file" : "link",
      target: str(a.target),
      mime: optStr(a.mime),
      size: typeof a.size === "number" ? a.size : undefined,
    })),
    completedAt: optStr(raw.completedAt),
    snoozeCount: num(raw.snoozeCount, 0),
    origin: raw.origin === "notepad" ? "notepad" : undefined,
    order: num(raw.order, 0),
  };
}

export function normalizeProject(raw: Record<string, unknown>): Project {
  const statuses = ["planned", "active", "paused", "done", "archived"];
  return {
    ...base(raw),
    name: str(raw.name, "(senza nome)"),
    parentId: optStr(raw.parentId),
    description: str(raw.description),
    categoryId: optStr(raw.categoryId),
    status: (statuses.includes(str(raw.status)) ? raw.status : "active") as Project["status"],
    priority: prio(raw.priority),
    start: optStr(raw.start),
    end: optStr(raw.end),
    goals: str(raw.goals),
    color: str(raw.color, "#6366f1"),
    milestones: arr<Record<string, unknown>>(raw.milestones).map((m) => ({
      id: str(m.id) || newId(),
      title: str(m.title),
      date: optStr(m.date),
      doneAt: optStr(m.doneAt),
    })),
    notes: str(raw.notes),
    tags: strArr(raw.tags),
  };
}

export function normalizeEvent(raw: Record<string, unknown>): HubEvent {
  const t = normalizeTask({ recurrence: raw.recurrence });
  return {
    ...base(raw),
    title: str(raw.title, "(senza titolo)"),
    start: str(raw.start),
    end: str(raw.end, str(raw.start)),
    allDay: bool(raw.allDay),
    location: str(raw.location),
    notes: str(raw.notes),
    projectId: optStr(raw.projectId),
    categoryId: optStr(raw.categoryId),
    recurrence: t.recurrence,
    reminderOffsets: arr<unknown>(raw.reminderOffsets).filter((n): n is number => typeof n === "number"),
  };
}

export function normalizeNote(raw: Record<string, unknown>): Note {
  return {
    ...base(raw),
    title: str(raw.title),
    body: str(raw.body),
    kind: (["note", "meeting", "reference", "folder", "pdf", "email"].includes(str(raw.kind)) ? raw.kind : "note") as Note["kind"],
    projectId: optStr(raw.projectId),
    tags: strArr(raw.tags),
    pinned: bool(raw.pinned),
    taskIds: strArr(raw.taskIds),
    doc: raw.doc && typeof raw.doc === "object" && (raw.doc as { type?: string }).type === "doc" ? raw.doc : undefined,
    parentId: optStr(raw.parentId),
    icon: optStr(raw.icon),
    order: typeof raw.order === "number" ? raw.order : undefined,
    file:
      raw.file && typeof raw.file === "object" && typeof (raw.file as { target?: unknown }).target === "string"
        ? { target: String((raw.file as { target: string }).target), name: str((raw.file as { name?: unknown }).name, "documento.pdf"), size: typeof (raw.file as { size?: unknown }).size === "number" ? ((raw.file as { size: number }).size) : undefined }
        : undefined,
    email:
      raw.email && typeof raw.email === "object"
        ? (() => {
            const e = raw.email as Record<string, unknown>;
            return { subject: str(e.subject), from: optStr(e.from), to: optStr(e.to), date: optStr(e.date), attachments: typeof e.attachments === "number" ? e.attachments : undefined };
          })()
        : undefined,
    fulltext: typeof raw.fulltext === "string" ? raw.fulltext : undefined,
    annotations: Array.isArray(raw.annotations) ? (raw.annotations as PdfAnnotation[]).filter((a) => a && typeof a.page === "number" && typeof a.type === "string") : undefined,
  };
}

export function normalizeInbox(raw: Record<string, unknown>): InboxItem {
  return { ...base(raw), text: str(raw.text), source: (["manual", "capture", "widget"].includes(str(raw.source)) ? raw.source : "manual") as InboxItem["source"] };
}

export function normalizeDiagram(raw: Record<string, unknown>): Diagram {
  return {
    ...base(raw),
    title: str(raw.title, "Diagramma senza titolo"),
    engine: raw.engine === "hub" || raw.engine === "excalidraw" ? raw.engine : "drawio",
    scene: raw.scene && typeof raw.scene === "object" ? raw.scene : undefined,
    description: str(raw.description),
    projectId: optStr(raw.projectId),
    tags: strArr(raw.tags),
    xml: str(raw.xml),
    previewRev: num(raw.previewRev, 0),
  };
}

export function blankDiagram(partial: Partial<Diagram> = {}): Diagram {
  const now = nowLocal();
  return normalizeDiagram({ id: newId(), rev: 0, createdAt: now, updatedAt: now, ...partial } as Record<string, unknown>);
}

export const NORMALIZERS: { [K in Collection]: (raw: Record<string, unknown>) => unknown } = {
  tasks: normalizeTask,
  projects: normalizeProject,
  events: normalizeEvent,
  notes: normalizeNote,
  inbox: normalizeInbox,
  diagrams: normalizeDiagram,
  devices: normalizeDevice,
  subnets: normalizeSubnet,
};

export const CATEGORY_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#ec4899", "#8b5cf6", "#64748b"];

export const DEFAULT_CATEGORIES: Category[] = [
  { id: "lavoro", name: "Lavoro", color: "#6366f1" },
  { id: "personale", name: "Personale", color: "#10b981" },
  { id: "universita", name: "Università", color: "#0ea5e9" },
  { id: "acquisti", name: "Acquisti", color: "#f59e0b" },
  { id: "formazione", name: "Formazione", color: "#8b5cf6" },
];

export function defaultSettings(): Settings {
  return {
    version: 1,
    theme: "system",
    categories: DEFAULT_CATEGORIES,
    workDays: [1, 2, 3, 4, 5],
    workStart: "09:00",
    workEnd: "18:00",
    dailyCapacityMin: 6 * 60,
    notifications: {
      enabled: true,
      dueOffsetMin: 15,
      dueDayTime: "09:00",
      overdueTimes: ["09:30", "14:30"],
      briefingEnabled: true,
      briefingTime: "08:30",
      weeklySummary: true,
      quietStart: "22:00",
      quietEnd: "07:30",
    },
    shortcut: "Ctrl+Alt+Space",
    staleDays: 14,
    customDevices: [],
    deviceKinds: DEFAULT_DEVICE_KINDS,
  };
}

export function normalizeSettings(raw: unknown): Settings {
  const d = defaultSettings();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Record<string, unknown>;
  const n = (r.notifications ?? {}) as Record<string, unknown>;
  const timeOk = (v: unknown, def: string) => (typeof v === "string" && /^\d{2}:\d{2}$/.test(v) ? v : def);
  return {
    version: 1,
    theme: (["system", "light", "dark"].includes(str(r.theme)) ? r.theme : d.theme) as Settings["theme"],
    categories: Array.isArray(r.categories)
      ? (r.categories as Record<string, unknown>[]).filter((c) => str(c.id) && str(c.name)).map((c) => ({ id: str(c.id), name: str(c.name), color: str(c.color, "#64748b") }))
      : d.categories,
    workDays: Array.isArray(r.workDays) ? (r.workDays as number[]).filter((x) => typeof x === "number") : d.workDays,
    workStart: timeOk(r.workStart, d.workStart),
    workEnd: timeOk(r.workEnd, d.workEnd),
    dailyCapacityMin: num(r.dailyCapacityMin, d.dailyCapacityMin),
    notifications: {
      enabled: bool(n.enabled, d.notifications.enabled),
      dueOffsetMin: num(n.dueOffsetMin, d.notifications.dueOffsetMin),
      dueDayTime: timeOk(n.dueDayTime, d.notifications.dueDayTime),
      overdueTimes: Array.isArray(n.overdueTimes) ? (n.overdueTimes as string[]).filter((t) => /^\d{2}:\d{2}$/.test(t)) : d.notifications.overdueTimes,
      briefingEnabled: bool(n.briefingEnabled, d.notifications.briefingEnabled),
      briefingTime: timeOk(n.briefingTime, d.notifications.briefingTime),
      weeklySummary: bool(n.weeklySummary, d.notifications.weeklySummary),
      quietStart: timeOk(n.quietStart, d.notifications.quietStart),
      quietEnd: timeOk(n.quietEnd, d.notifications.quietEnd),
    },
    shortcut: str(r.shortcut, d.shortcut),
    staleDays: Math.max(3, num(r.staleDays, d.staleDays)),
    lastBriefing: optStr(r.lastBriefing),
    lastReview: optStr(r.lastReview),
    lastOverdueNotice: optStr(r.lastOverdueNotice),
    lastWeeklySummary: optStr(r.lastWeeklySummary),
    notepadNoteId: optStr(r.notepadNoteId),
    userName: typeof r.userName === "string" ? r.userName : "Nicola",
    encryptionPromptDismissed: r.encryptionPromptDismissed === true,
    customDevices: Array.isArray(r.customDevices)
      ? (r.customDevices as Record<string, unknown>[])
          .filter((d) => d && typeof d.id === "string" && typeof d.label === "string")
          .map((d) => ({ id: String(d.id), label: String(d.label), vendor: optStr(d.vendor), color: typeof d.color === "string" ? d.color : "#64748b", image: typeof d.image === "string" && d.image.startsWith("data:image/") ? d.image : undefined, icon: optStr(d.icon) }))
      : [],
    deviceKinds: (() => {
      const list = Array.isArray(r.deviceKinds)
        ? (r.deviceKinds as Record<string, unknown>[]).filter((k) => k && str(k.id).trim() && str(k.label).trim()).map((k) => ({ id: str(k.id).trim(), label: str(k.label).trim(), icon: str(k.icon, "other") }))
        : [];
      const unique = list.filter((k, i) => list.findIndex((x) => x.id === k.id) === i);
      if (!unique.length) return d.deviceKinds;
      return unique.some((k) => k.id === "other") ? unique : [...unique, DEFAULT_DEVICE_KINDS[DEFAULT_DEVICE_KINDS.length - 1]];
    })(),
  };
}

export function blankTask(partial: Partial<Task> = {}): Task {
  const now = nowLocal();
  return normalizeTask({ id: newId(), rev: 0, createdAt: now, updatedAt: now, status: "todo", priority: 0, ...partial } as Record<string, unknown>);
}

export function blankProject(partial: Partial<Project> = {}): Project {
  const now = nowLocal();
  return normalizeProject({ id: newId(), rev: 0, createdAt: now, updatedAt: now, status: "active", ...partial } as Record<string, unknown>);
}

export function blankEvent(partial: Partial<HubEvent> = {}): HubEvent {
  const now = nowLocal();
  return normalizeEvent({ id: newId(), rev: 0, createdAt: now, updatedAt: now, reminderOffsets: [15], ...partial } as Record<string, unknown>);
}

export function blankNote(partial: Partial<Note> = {}): Note {
  const now = nowLocal();
  return normalizeNote({ id: newId(), rev: 0, createdAt: now, updatedAt: now, ...partial } as Record<string, unknown>);
}

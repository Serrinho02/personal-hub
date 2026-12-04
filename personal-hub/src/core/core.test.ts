import { describe, expect, it } from "vitest";
import { blankEvent, blankTask, defaultSettings, normalizeSettings } from "./model";
import { nextOccurrence, occurrencesBetween } from "./recurrence";
import { computeFocus, daysOverdue, dayLoad, isOverdue, overlapsOn } from "./selectors";
import { buildSchedule, missedReminders } from "./schedule";
import { computeStats } from "./stats";
import { duplicateTasks, forgottenTasks } from "./insights";
import { searchAll } from "./search";

const now = new Date(2026, 10, 27, 10, 0); // ven 27/11/2026 10:00
const s = defaultSettings();

describe("ricorrenze", () => {
  it("mensile mantiene il giorno e gestisce fine mese", () => {
    expect(nextOccurrence({ freq: "monthly", interval: 1, mode: "fixed" }, "2026-01-31", "2026-01-31")).toBe("2026-02-28");
  });
  it("fixed salta le occorrenze passate", () => {
    expect(nextOccurrence({ freq: "weekly", interval: 1, mode: "fixed" }, "2026-11-02", "2026-11-27")).toBe("2026-11-30");
  });
  it("afterDone parte dal completamento", () => {
    expect(nextOccurrence({ freq: "daily", interval: 3, mode: "afterDone" }, "2026-11-02", "2026-11-27")).toBe("2026-11-30");
  });
  it("settimanale su più giorni", () => {
    const r = { freq: "weekly" as const, interval: 1, weekdays: [1, 4], mode: "fixed" as const };
    expect(occurrencesBetween(r, "2026-11-30", "2026-11-30", "2026-12-10")).toEqual(["2026-11-30", "2026-12-03", "2026-12-07", "2026-12-10"]);
  });
  it("ogni 2 settimane il martedì", () => {
    const r = { freq: "weekly" as const, interval: 2, weekdays: [2], mode: "fixed" as const };
    expect(occurrencesBetween(r, "2026-12-01", "2026-12-01", "2026-12-31")).toEqual(["2026-12-01", "2026-12-15", "2026-12-29"]);
  });
});

describe("ritardi e focus", () => {
  const late = blankTask({ title: "Relazione", due: "2026-11-24", priority: 3 });
  const todayTimed = blankTask({ title: "Call", due: "2026-11-27T09:00" });
  const tomorrow = blankTask({ title: "Domani", due: "2026-11-28" });
  const noDate = blankTask({ title: "Senza data" });
  it("calcola giorni di ritardo", () => {
    expect(isOverdue(late, now)).toBe(true);
    expect(daysOverdue(late, now)).toBe(3);
    expect(isOverdue(todayTimed, now)).toBe(true);
    expect(isOverdue(tomorrow, now)).toBe(false);
  });
  it("ordina il focus per punteggio", () => {
    const f = computeFocus([noDate, tomorrow, todayTimed, late], [], s, {}, now);
    expect(f.entries.map((e) => e.task.title)).toEqual(["Relazione", "Call", "Domani"]);
    expect(f.entries[0].reasons[0]).toContain("3 giorni");
  });
  it("rileva sovraccarico e sovrapposizioni", () => {
    const big = blankTask({ title: "Grande", due: "2026-11-30", estimate: 400 });
    const meet = blankEvent({ title: "Riunione", start: "2026-11-30T10:00", end: "2026-11-30T11:00" });
    const block = blankTask({ title: "Blocco", plannedStart: "2026-11-30T10:30", plannedEnd: "2026-11-30T12:00" });
    expect(dayLoad([big], [meet], s, "2026-11-30").overloaded).toBe(true);
    expect(overlapsOn([block], [meet], "2026-11-30")).toHaveLength(1);
  });
});

describe("notifiche", () => {
  it("pianifica promemoria, scadenze ed eventi nelle 48 ore", () => {
    const t = blankTask({ title: "Inviare", due: "2026-11-27T15:00" });
    const r = blankTask({ title: "Con promemoria", due: "2026-11-28", reminders: [{ id: "r1", offsetMin: 60 }] });
    const ev = blankEvent({ title: "Dentista", start: "2026-11-28T16:00", end: "2026-11-28T17:00", reminderOffsets: [30] });
    const sched = buildSchedule([t, r], [ev], s, now);
    const keys = sched.map((e) => e.key.split(":")[0]);
    expect(keys).toContain("due");
    expect(keys).toContain("rem");
    expect(keys).toContain("ev");
    expect(keys).toContain("brief");
    const rem = sched.find((e) => e.key.startsWith("rem"))!;
    expect(new Date(rem.at).getHours()).toBe(8); // 09:00 - 60 min
  });
  it("trova i promemoria persi ad app chiusa", () => {
    const t = blankTask({ title: "Perso", reminders: [{ id: "x", at: "2026-11-27T08:00" }] });
    expect(missedReminders([t], s, now)).toHaveLength(1);
  });
});

describe("statistiche e intelligenza", () => {
  it("puntualità e serie", () => {
    const a = blankTask({ status: "done", due: "2026-11-26", completedAt: "2026-11-26T10:00:00" });
    const b = blankTask({ status: "done", due: "2026-11-20", completedAt: "2026-11-25T10:00:00" });
    const st = computeStats([a, b], s.categories, now);
    expect(st.onTimePct).toBe(50);
    expect(st.avgDelayDays).toBe(5);
    expect(st.streak).toBe(2);
  });
  it("duplicati e dimenticate", () => {
    const a = blankTask({ title: "Inviare la documentazione a Pietro" });
    const b = blankTask({ title: "inviare documentazione Pietro" });
    expect(duplicateTasks([a, b])).toHaveLength(1);
    const old = blankTask({ title: "Vecchia", updatedAt: "2026-10-01T10:00:00" });
    expect(forgottenTasks([old, a], s, now)).toEqual([old]);
  });
  it("ricerca senza accenti", () => {
    const t = blankTask({ title: "Università: piano di studi" });
    expect(searchAll("universita piano", { tasks: [t], projects: [], notes: [], events: [], inbox: [] })).toHaveLength(1);
  });
});

describe("impostazioni: categorie dei dispositivi", () => {
  it("predefinite, uniche e con «Altro» sempre presente", () => {
    expect(normalizeSettings({}).deviceKinds.map((k) => k.id)).toContain("switch");
    const k = normalizeSettings({ deviceKinds: [{ id: "lb", label: "LB", icon: "scale" }, { id: "lb", label: "doppio" }, { id: "", label: "x" }] }).deviceKinds;
    expect(k.map((x) => x.id)).toEqual(["lb", "other"]);
  });
});

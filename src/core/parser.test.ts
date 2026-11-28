import { describe, expect, it } from "vitest";
import { parseCapture, parsedDue } from "./parser";

// Venerdì 27 novembre 2026, ore 20:46
const today = new Date(2026, 10, 27, 20, 46);
const ctx = {
  today,
  projects: [
    { id: "p1", name: "OOBM", categoryId: "work" },
    { id: "p2", name: "Tesi triennale", categoryId: "uni" },
  ],
  categories: [
    { id: "work", name: "Lavoro" },
    { id: "home", name: "Personale" },
  ],
  people: ["Pietro"],
};

describe("parseCapture", () => {
  it("esempio della specifica", () => {
    const p = parseCapture("Ricordami venerdì alle 10 di inviare la documentazione a Pietro per il progetto OOBM", ctx);
    expect(p.title).toBe("Inviare la documentazione a Pietro");
    expect(p.date).toBe("2026-12-04");
    expect(p.time).toBe("10:00");
    expect(p.projectId).toBe("p1");
    expect(p.categoryId).toBe("work");
    expect(p.people).toEqual(["Pietro"]);
    expect(p.remind).toBe(true);
    expect(parsedDue(p)).toBe("2026-12-04T10:00");
  });

  it("domani, priorità e tag", () => {
    const p = parseCapture("Chiamare il commercialista domani !alta #fisco", ctx);
    expect(p.title).toBe("Chiamare il commercialista");
    expect(p.date).toBe("2026-11-28");
    expect(p.priority).toBe(3);
    expect(p.tags).toEqual(["fisco"]);
  });

  it("entro una data con mese", () => {
    const p = parseCapture("Consegnare relazione entro il 15 dicembre #tesi-triennale", ctx);
    expect(p.date).toBe("2026-12-15");
    expect(p.deadline).toBe(true);
    expect(p.projectId).toBe("p2");
    expect(p.title).toBe("Consegnare relazione");
  });

  it("data numerica passata va all'anno successivo", () => {
    const p = parseCapture("Rinnovo assicurazione 10/01", ctx);
    expect(p.date).toBe("2027-01-10");
  });

  it("tra N giorni e orario del pomeriggio", () => {
    const p = parseCapture("Riunione fornitori tra 3 giorni alle 3 del pomeriggio", ctx);
    expect(p.date).toBe("2026-11-30");
    expect(p.time).toBe("15:00");
    expect(p.title).toBe("Riunione fornitori");
  });

  it("ricorrenza settimanale con giorni", () => {
    const p = parseCapture("Report settimanale ogni lunedì e giovedì alle 9", ctx);
    expect(p.recurrence).toEqual({ freq: "weekly", interval: 1, weekdays: [1, 4], mode: "fixed" });
    expect(p.date).toBe("2026-11-30");
    expect(p.time).toBe("09:00");
    expect(p.title).toBe("Report settimanale");
  });

  it("ogni 2 settimane", () => {
    const p = parseCapture("Pulizia filtri ogni 2 settimane", ctx);
    expect(p.recurrence).toMatchObject({ freq: "weekly", interval: 2 });
    expect(p.date).toBe("2026-11-27");
  });

  it("solo orario già passato = domani", () => {
    const p = parseCapture("Backup NAS alle 8", ctx);
    expect(p.date).toBe("2026-11-28");
    expect(p.time).toBe("08:00");
  });

  it("persona con @ e stima", () => {
    const p = parseCapture("Revisione config firewall @Marco ~1h30 urgente", ctx);
    expect(p.people).toEqual(["Marco"]);
    expect(p.estimate).toBe(90);
    expect(p.priority).toBe(4);
    expect(p.title).toBe("Revisione config firewall");
  });

  it("venerdì prossimo e categoria", () => {
    const p = parseCapture("Cena con amici venerdì prossimo #personale", ctx);
    expect(p.date).toBe("2026-12-04");
    expect(p.categoryId).toBe("home");
  });

  it("testo senza date resta una nota per l'inbox", () => {
    const p = parseCapture("Idea: dashboard per i log del firewall", ctx);
    expect(p.date).toBeUndefined();
    expect(p.title).toBe("Idea: dashboard per i log del firewall");
  });

  it("stasera imposta le 20", () => {
    const p = parseCapture("Comprare il latte stasera", ctx);
    expect(p.date).toBe("2026-11-27");
    expect(p.time).toBe("20:00");
  });
});

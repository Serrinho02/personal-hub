import { describe, expect, it } from "vitest";
import { detectTrigger, matches, removeTrigger, timingOptions } from "./suggest";

describe("suggerimenti del campo attività", () => {
  it("riconosce # ! e - solo a inizio parola", () => {
    expect(detectTrigger("chiamare #eur", 13)).toEqual({ char: "#", start: 9, query: "eur" });
    expect(detectTrigger("chiamare !", 10)).toEqual({ char: "!", start: 9, query: "" });
    expect(detectTrigger("report -dom", 11)).toEqual({ char: "-", start: 7, query: "dom" });
    expect(detectTrigger("porta FW-01", 11)).toBeNull();
    expect(detectTrigger("ciao!", 5)).toBeNull();
    expect(detectTrigger("#", 1)).toEqual({ char: "#", start: 0, query: "" });
    expect(detectTrigger("chiamare #euro poi", 18)).toBeNull();
  });
  it("toglie il comando completato", () => {
    expect(removeTrigger("chiamare #eur", { char: "#", start: 9, query: "eur" })).toBe("chiamare ");
    expect(removeTrigger("#eur chiamare", { char: "#", start: 0, query: "eur" })).toBe("chiamare");
  });
  it("propone tempi coerenti con l'ora attuale", () => {
    const morning = timingOptions(new Date(2026, 10, 30, 9, 2));
    expect(morning.find((o) => o.id === "1h")!.due).toBe("2026-11-30T10:05");
    expect(morning.find((o) => o.id === "sera")!.due).toBe("2026-11-30T18:00");
    expect(morning.find((o) => o.id === "dom")!.due).toBe("2026-12-01T09:00");
    expect(morning.find((o) => o.id === "lun")!.due).toBe("2026-12-07T09:00");
    const evening = timingOptions(new Date(2026, 10, 30, 21, 0));
    expect(evening.some((o) => o.id === "sera")).toBe(false);
  });
  it("cerca per inizio di parola e senza accenti", () => {
    expect(matches("eur", "Euro Digitale")).toBe(true);
    expect(matches("dig", "Euro Digitale")).toBe(true);
    expect(matches("lune", "lunedì prossimo")).toBe(true);
    expect(matches("xyz", "Euro Digitale")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { blankDevice, deviceWarnings, devicesFromCsv, devicesToCsv, ipKey, parseCsv } from "./devices";

describe("inventario", () => {
  it("avvisi: IP non valido, duplicati, supporto scaduto", () => {
    const a = blankDevice({ name: "FW-01", mgmtIp: "10.0.0.1/24", serial: "FG3K1", supportUntil: "2025-01-01" });
    const b = blankDevice({ name: "fw-01", mgmtIp: "10.0.0.1", serial: "fg3k1" });
    const c = blankDevice({ name: "SW", mgmtIp: "10.0.0.300" });
    const w = deviceWarnings(a, [a, b, c], "2026-12-03");
    expect(w).toEqual(expect.arrayContaining(["IP di gestione già usato da un altro dispositivo", "Hostname duplicato", "Numero di serie duplicato", "Supporto scaduto"]));
    expect(deviceWarnings(c, [a, b, c], "2026-12-03")).toContain("IP di gestione non valido");
  });
  it("ordina gli IP in modo naturale", () => {
    expect(["10.0.0.10", "10.0.0.9", "9.1.1.1"].sort((x, y) => ipKey(x).localeCompare(ipKey(y)))).toEqual(["9.1.1.1", "10.0.0.9", "10.0.0.10"]);
  });
  it("CSV: andata e ritorno con «;», virgolette e intestazioni italiane", () => {
    const d = blankDevice({ name: "SW-01", kind: "switch", mgmtIp: "10.1.1.2", notes: 'riga "uno"; due', projectId: "p1" });
    const csv = devicesToCsv([d], () => "OOBM");
    expect(csv.startsWith("﻿Hostname;Tipo;Stato")).toBe(true);
    const back = devicesFromCsv(csv, (n) => (n === "OOBM" ? "p1" : undefined));
    expect(back[0]).toMatchObject({ name: "SW-01", kind: "switch", mgmtIp: "10.1.1.2", notes: 'riga "uno"; due', projectId: "p1", status: "active" });
  });
  it("CSV da Excel inglese con virgole e date italiane", () => {
    const rows = devicesFromCsv("Hostname,IP,Model,Serial Number,End of support\nAP-01,10.2.0.5,Aruba AP-515,CN123,31/12/2027\n", () => undefined);
    expect(rows[0]).toMatchObject({ name: "AP-01", mgmtIp: "10.2.0.5", model: "Aruba AP-515", serial: "CN123", supportUntil: "2027-12-31", kind: "ap" });
    expect(parseCsv('a;b\n"x;y";"z\nw"\n')).toEqual([["a", "b"], ["x;y", "z\nw"]]);
  });
});

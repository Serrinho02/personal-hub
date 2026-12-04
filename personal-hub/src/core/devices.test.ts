import { describe, expect, it } from "vitest";
import { kindFromText, kindLabel, setDeviceKinds, blankDevice, deviceWarnings, devicesFromCsv, devicesToCsv, haCandidates, ipClashes, ipKey, parseCsv, parseIfaceList, suggestClusterName } from "./devices";
import { duplicateIps, ipamReport } from "./ipam";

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
  it("cluster HA: IP condivisi non sono duplicati", () => {
    const base = { kind: "firewall" as const, vendor: "Fortinet", model: "FortiGate 3201F", projectId: "p1" };
    // una sola porta di gestione: lo stesso IP passa da un nodo all'altro
    const a = blankDevice({ ...base, name: "FW-MI-01", mgmtIp: "10.0.0.1/24" });
    const b = blankDevice({ ...base, name: "FW-MI-02", mgmtIp: "10.0.0.1/24" });
    // due porte: IP di cluster + uno per macchina
    const c = blankDevice({ ...base, name: "FW-RM-A", mgmtIp: "10.1.0.11/24", interfaces: parseIfaceList("mgmt-vip=10.1.0.10/24") });
    const d = blankDevice({ ...base, name: "FW-RM-B", mgmtIp: "10.1.0.12/24", interfaces: parseIfaceList("mgmt-vip=10.1.0.10/24") });
    const other = blankDevice({ name: "SW-01", kind: "switch", mgmtIp: "10.1.0.12", projectId: "p1" });
    const all = [a, b, c, d, other];
    expect(deviceWarnings(a, all, "2026-12-04")).toContain("IP di gestione già usato da un altro dispositivo");
    expect(haCandidates(all).map((g) => g.map((x) => x.name).sort())).toEqual([["FW-MI-01", "FW-MI-02"], ["FW-RM-A", "FW-RM-B"]]);
    expect(suggestClusterName([a, b])).toBe("FW-MI");
    expect(suggestClusterName([c, d])).toBe("FW-RM");
    const ha = all.map((x) => (x.kind === "firewall" ? { ...x, haCluster: x.name.slice(0, 5) } : x));
    expect(deviceWarnings(ha[0], ha, "2026-12-04")).toEqual([]);
    expect(deviceWarnings(ha[2], ha, "2026-12-04")).toEqual([]);
    // il VIP condiviso non è un conflitto, l'IP del nodo B usato anche dallo switch sì
    expect(deviceWarnings(ha[3], ha, "2026-12-04")).toContain("IP di gestione già usato da un altro dispositivo");
    expect(ipClashes(ha[3], ha).map((x) => x.name)).toEqual(["SW-01"]);
    expect(haCandidates(ha)).toEqual([]);
    expect([...duplicateIps(ha).keys()]).toHaveLength(1);
    expect(ipamReport([], ha).flatMap((r) => r.conflicts)).toHaveLength(1);
    // cluster con lo stesso nome in un altro progetto: sono apparati diversi
    const e = { ...ha[0], id: "x", projectId: "p2" };
    expect(deviceWarnings(e, [...ha, e], "2026-12-04")).toContain("IP di gestione già usato da un altro dispositivo");
  });
  it("CSV: colonna Cluster HA", () => {
    const d = blankDevice({ name: "FW-01", haCluster: "FW-MI" });
    expect(devicesFromCsv(devicesToCsv([d], () => ""), () => undefined)[0]).toMatchObject({ haCluster: "FW-MI" });
  });
  it("categorie personalizzate", () => {
    setDeviceKinds([
      { id: "firewall", label: "Firewall", icon: "firewall" },
      { id: "lb", label: "Load balancer", icon: "scale" },
    ]);
    expect(kindLabel("lb")).toBe("Load balancer");
    expect(kindLabel("other")).toBe("Altro");
    expect(kindFromText("load balancer")).toBe("lb");
    expect(kindFromText("", "FortiGate 100F")).toBe("firewall");
    // «Switch» non c'è più tra le categorie: ripiega su Altro
    expect(kindFromText("", "Catalyst 9300")).toBe("other");
    const csv = devicesToCsv([blankDevice({ name: "LB-01", kind: "lb" })], () => "");
    expect(csv).toContain("Load balancer");
    expect(devicesFromCsv(csv, () => undefined)[0].kind).toBe("lb");
    // una categoria sconosciuta resta (non diventa «Altro» al salvataggio)
    expect(blankDevice({ kind: "vecchia" }).kind).toBe("vecchia");
    setDeviceKinds(undefined);
  });
});

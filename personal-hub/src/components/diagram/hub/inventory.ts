/** Ponte tra inventario dispositivi e diagrammi: tipo di icona e dettagli mostrati sul nodo. */
import type { Device } from "../../../core/devices";

const V = (d: Device) => d.vendor.toLowerCase();

/** Voce del catalogo più adatta al dispositivo (marchio + tipo). */
export function catalogKindFor(d: Device): string {
  const r = catalogKindRaw(d);
  return r ?? catalogKindRaw({ ...d, kind: "other" }) ?? "server";
}

function catalogKindRaw(d: Device): string | undefined {
  const v = V(d);
  const m = d.model.toLowerCase();
  if (v.includes("fortinet") || /^forti|^fg|^fsw|^fap/.test(m)) {
    return ({ firewall: "fortigate", switch: "fortiswitch", ap: "fortiap", wlc: "fortigate", router: "fortigate", server: "server", storage: "storage", other: "fortigate" } as Record<string, string>)[d.kind];
  }
  if (v.includes("cisco") || v.includes("meraki")) {
    if (m.includes("meraki") || /^m[xsr]\d/.test(m)) return ({ firewall: "merakimx", router: "merakimx", switch: "merakims", ap: "merakimr", wlc: "merakidash", server: "ciscoucs", storage: "storage", other: "ciscorouter" } as Record<string, string>)[d.kind];
    if (d.kind === "firewall") return m.includes("asa") ? "ciscoasa" : "ciscofirewall";
    if (d.kind === "switch") return m.includes("nexus") || /^n\dk/.test(m) ? "cisconexus" : /95\d\d|core/.test(m) ? "ciscocore" : "ciscoswitch";
    return ({ router: "ciscorouter", ap: "ciscoap", wlc: "ciscowlc", server: "ciscoucs", storage: "storage", other: "ciscorouter" } as Record<string, string>)[d.kind];
  }
  if (v.includes("aruba") || v.includes("hpe") || /^(cx|6[0-9]00|8[0-9]{3}|ap-)/.test(m)) {
    if (d.kind === "switch") return /8\d{3}|10\d{3}|core/.test(m) ? "arubacxcore" : "arubacx";
    return ({ firewall: "arubagateway", router: "arubagateway", ap: "arubaap", wlc: "arubacontroller", server: "proliant", storage: "alletra", other: "arubacx" } as Record<string, string>)[d.kind];
  }
  if (v.includes("juniper") || v.includes("mist")) {
    return ({ firewall: "junipersrx", router: "junipermx", switch: "juniperex", ap: "junipermist", wlc: "mistcloud", server: "server", storage: "storage", other: "junipermx" } as Record<string, string>)[d.kind];
  }
  return ({ firewall: "firewall", router: "router", switch: "switch", ap: "ap", wlc: "wlc", server: "server", storage: "storage", other: "server" } as Record<string, string>)[d.kind];
}

/** Righe sotto l'icona: IP di gestione e modello. */
export const deviceSub = (d: Device) => [d.mgmtIp.trim(), d.model.trim()].filter(Boolean).join("\n") || undefined;
export const deviceLabel = (d: Device) => d.name.trim() || d.mgmtIp.trim() || "Dispositivo";

/** Dati del nodo di un dispositivo dell'inventario. */
export const nodeDataFor = (d: Device) => ({ kind: catalogKindFor(d), label: deviceLabel(d), sub: deviceSub(d), deviceId: d.id });

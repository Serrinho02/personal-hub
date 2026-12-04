/** Inventario dei dispositivi di rete: modello, normalizzazione, controlli e import/export CSV. */
import { newId } from "./ids";
import { nowLocal } from "./dates";
import type { Base } from "./types";

/** Categorie predefinite; l'utente può rinominarle, toglierle o aggiungerne altre (Impostazioni). */
export type BuiltinKind = "firewall" | "switch" | "router" | "ap" | "wlc" | "server" | "storage" | "other";
/** Id della categoria: una predefinita oppure una creata dall'utente. */
export type DeviceKind = string;

export interface DeviceKindDef {
  id: DeviceKind;
  label: string;
  /** nome dell'icona (vedi DeviceIcons) */
  icon: string;
}
export type DeviceStatus = "planned" | "active" | "maintenance" | "retired";

export type IfaceRole = "mgmt" | "service" | "p2p" | "vip" | "loopback" | "ha" | "other";

/** Interfaccia / indirizzo del dispositivo (anche punto-punto verso altri apparati). */
export interface DeviceInterface {
  id: string;
  /** es. port1, wan1, vlan100, Gi1/0/1 */
  name: string;
  /** IP con prefisso, es. 10.0.0.1/30 */
  ip: string;
  vlan: string;
  role: IfaceRole;
  /** apparato o nome all'altro capo (punto-punto) */
  peer: string;
  description: string;
}

export type CredKind = "ssh" | "https" | "console" | "snmp" | "api" | "other";

/** Credenziale d'accesso: salvata solo quando la cartella dati è cifrata. */
export interface DeviceCredential {
  id: string;
  label: string;
  kind: CredKind;
  username: string;
  password: string;
  port?: number;
  notes: string;
}

export const IFACE_ROLES: { id: IfaceRole; label: string; color: string }[] = [
  { id: "mgmt", label: "Management", color: "#6366f1" },
  { id: "service", label: "Servizio", color: "#0ea5e9" },
  { id: "p2p", label: "Punto-punto", color: "#f59e0b" },
  { id: "vip", label: "VIP / cluster", color: "#ec4899" },
  { id: "ha", label: "HA / sync", color: "#14b8a6" },
  { id: "loopback", label: "Loopback", color: "#8b5cf6" },
  { id: "other", label: "Altro", color: "#64748b" },
];
export const CRED_KINDS: { id: CredKind; label: string; port?: number }[] = [
  { id: "ssh", label: "SSH", port: 22 },
  { id: "https", label: "Web (HTTPS)", port: 443 },
  { id: "console", label: "Console" },
  { id: "snmp", label: "SNMP" },
  { id: "api", label: "API / token" },
  { id: "other", label: "Altro" },
];

export interface Device extends Base {
  /** hostname */
  name: string;
  kind: DeviceKind;
  status: DeviceStatus;
  vendor: string;
  model: string;
  serial: string;
  /** IP di gestione (anche con /prefisso) */
  mgmtIp: string;
  /** altri indirizzi, liberi */
  otherIps: string;
  vlans: string;
  firmware: string;
  /** sede, edificio, rack/U */
  location: string;
  role: string;
  /** cluster HA: gli apparati dello stesso cluster possono condividere IP (VIP, management) */
  haCluster: string;
  /** indirizzo dell'interfaccia web (se diverso da https://IP) */
  url: string;
  /** fine supporto / garanzia (YYYY-MM-DD) */
  supportUntil?: string;
  projectId?: string;
  notes: string;
  tags: string[];
  interfaces: DeviceInterface[];
  credentials: DeviceCredential[];
}

export const DEFAULT_DEVICE_KINDS: DeviceKindDef[] = [
  { id: "firewall", label: "Firewall", icon: "firewall" },
  { id: "switch", label: "Switch", icon: "switch" },
  { id: "router", label: "Router", icon: "router" },
  { id: "ap", label: "Access point", icon: "ap" },
  { id: "wlc", label: "Wireless controller", icon: "wlc" },
  { id: "server", label: "Server / VM", icon: "server" },
  { id: "storage", label: "Storage", icon: "storage" },
  { id: "other", label: "Altro", icon: "other" },
];

// categorie in uso (dalle impostazioni); «Altro» c'è sempre, è il ripiego
let kinds: DeviceKindDef[] = DEFAULT_DEVICE_KINDS;
export function setDeviceKinds(list?: DeviceKindDef[]) {
  const base = list?.length ? list : DEFAULT_DEVICE_KINDS;
  kinds = base.some((k) => k.id === "other") ? base : [...base, DEFAULT_DEVICE_KINDS[DEFAULT_DEVICE_KINDS.length - 1]];
}
export const deviceKinds = () => kinds;
export const kindDef = (id: DeviceKind): DeviceKindDef => kinds.find((k) => k.id === id) ?? DEFAULT_DEVICE_KINDS.find((k) => k.id === id) ?? { id, label: id, icon: "other" };
export const kindLabel = (id: DeviceKind) => kindDef(id).label;
export const DEVICE_STATUS: { id: DeviceStatus; label: string; color: string }[] = [
  { id: "active", label: "In produzione", color: "#10b981" },
  { id: "planned", label: "Pianificato", color: "#3b82f6" },
  { id: "maintenance", label: "In manutenzione", color: "#f59e0b" },
  { id: "retired", label: "Dismesso", color: "#9ca3af" },
];

const s = (v: unknown, d = "") => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);
const os = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

export function normalizeDevice(raw: Record<string, unknown>): Device {
  // una categoria non più esistente resta: la scheda la mostra come «Altro» finché non la cambi
  const kind = s(raw.kind).trim() || "other";
  const status = DEVICE_STATUS.some((k) => k.id === raw.status) ? (raw.status as DeviceStatus) : "active";
  return {
    id: s(raw.id),
    rev: typeof raw.rev === "number" ? raw.rev : 0,
    createdAt: s(raw.createdAt),
    updatedAt: s(raw.updatedAt),
    name: s(raw.name),
    kind,
    status,
    vendor: s(raw.vendor),
    model: s(raw.model),
    serial: s(raw.serial),
    mgmtIp: s(raw.mgmtIp),
    otherIps: s(raw.otherIps),
    vlans: s(raw.vlans),
    firmware: s(raw.firmware),
    location: s(raw.location),
    role: s(raw.role),
    haCluster: s(raw.haCluster).trim(),
    url: s(raw.url),
    supportUntil: os(raw.supportUntil) && /^\d{4}-\d{2}-\d{2}$/.test(String(raw.supportUntil)) ? String(raw.supportUntil) : undefined,
    projectId: os(raw.projectId),
    notes: s(raw.notes),
    tags: Array.isArray(raw.tags) ? raw.tags.filter((t): t is string => typeof t === "string") : [],
    interfaces: normalizeIfaces(raw),
    credentials: Array.isArray(raw.credentials)
      ? (raw.credentials as Record<string, unknown>[]).filter((c) => c && typeof c === "object").map((c) => ({
          id: s(c.id) || newId(),
          label: s(c.label),
          kind: CRED_KINDS.some((k) => k.id === c.kind) ? (c.kind as CredKind) : "ssh",
          username: s(c.username),
          password: s(c.password),
          port: typeof c.port === "number" && c.port > 0 && c.port < 65536 ? c.port : undefined,
          notes: s(c.notes),
        }))
      : [],
  };
}

function normalizeIfaces(raw: Record<string, unknown>): DeviceInterface[] {
  if (Array.isArray(raw.interfaces))
    return (raw.interfaces as Record<string, unknown>[])
      .filter((i) => i && typeof i === "object")
      .map((i) => ({
        id: s(i.id) || newId(),
        name: s(i.name),
        ip: s(i.ip),
        vlan: s(i.vlan),
        role: IFACE_ROLES.some((r) => r.id === i.role) ? (i.role as IfaceRole) : "other",
        peer: s(i.peer),
        description: s(i.description),
      }));
  // dati della versione precedente: «altri IP» in testo libero → interfacce
  return parseIfaceList(s(raw.otherIps));
}

/** «wan1 93.1.2.3/30, ha 169.254.0.1» oppure «port1=10.0.0.1/30@100>FW-B» → interfacce. */
export function parseIfaceList(text: string): DeviceInterface[] {
  const out: DeviceInterface[] = [];
  for (const part of text.split(/[;,\n]+/)) {
    const p = part.trim();
    if (!p) continue;
    const m = /^(?:([^\s=]+)\s*[=\s]\s*)?((?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?|[0-9a-f:]+:[0-9a-f:]*(?:\/\d{1,3})?)(?:@([\w-]+))?(?:\s*>\s*(.+))?$/i.exec(p);
    if (!m) continue;
    const name = m[1] ?? "";
    out.push({ id: newId(), name, ip: m[2], vlan: m[3] ?? "", role: /^ha|sync|hb/i.test(name) ? "ha" : /lo(op)?/i.test(name) && /^lo/i.test(name) ? "loopback" : m[4] ? "p2p" : "service", peer: (m[4] ?? "").trim(), description: "" });
  }
  return out;
}

/** Forma compatta per CSV: «port1=10.0.0.1/30@100>FW-B; mgmt=…». */
export function ifaceListText(list: DeviceInterface[]): string {
  return list.map((i) => `${i.name ? i.name + "=" : ""}${i.ip}${i.vlan ? "@" + i.vlan : ""}${i.peer ? ">" + i.peer : ""}`).join("; ");
}

/** Tutti gli indirizzi del dispositivo: management e interfacce. */
export function deviceAddresses(d: Device): { ip: string; label: string; role: IfaceRole; vlan: string; peer: string; iface?: DeviceInterface }[] {
  const out: { ip: string; label: string; role: IfaceRole; vlan: string; peer: string; iface?: DeviceInterface }[] = [];
  if (d.mgmtIp.trim()) out.push({ ip: d.mgmtIp.trim(), label: "management", role: "mgmt", vlan: "", peer: "" });
  for (const i of d.interfaces) if (i.ip.trim()) out.push({ ip: i.ip.trim(), label: i.name || "interfaccia", role: i.role, vlan: i.vlan, peer: i.peer, iface: i });
  return out;
}

export function blankDevice(partial: Partial<Device> = {}): Device {
  const now = nowLocal();
  return normalizeDevice({ id: newId(), rev: 0, createdAt: now, updatedAt: now, ...partial } as Record<string, unknown>);
}

/** IPv4 valido, con prefisso facoltativo. */
export function isIPv4(v: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/.exec(v.trim());
  return !!m && m.slice(1, 5).every((x) => Number(x) <= 255) && (m[5] === undefined || Number(m[5]) <= 32);
}
const isIPv6 = (v: string) => /^[0-9a-f:]+(?:\/\d{1,3})?$/i.test(v.trim()) && v.includes(":");
export const ipOnly = (v: string) => v.trim().split("/")[0];

/** Avvisi sul dispositivo: IP non valido, IP o hostname o seriale duplicati, supporto scaduto. */
/** Testo con tutti gli indirizzi (per la ricerca). */
export const addressText = (d: Device) => [d.mgmtIp, d.otherIps, ...d.interfaces.map((i) => `${i.name} ${i.ip} ${i.vlan} ${i.peer} ${i.description}`)].join(" ");

/**
 * «Proprietario» di un indirizzo: il dispositivo, oppure il suo cluster HA (per progetto).
 * Due apparati dello stesso cluster che usano lo stesso IP non sono un conflitto.
 */
export const ipOwner = (d: Device) => (d.haCluster.trim() ? `ha:${d.projectId ?? ""}:${d.haCluster.trim().toLowerCase()}` : d.id);
export const sameCluster = (a: Device, b: Device) => a.id === b.id || (!!a.haCluster.trim() && ipOwner(a) === ipOwner(b));

const ipsOf = (d: Device) => new Set([ipOnly(d.mgmtIp), ...d.interfaces.map((i) => ipOnly(i.ip))].filter(Boolean));

/** Dispositivi (fuori dal cluster di `d`) che usano uno dei suoi IP. */
export function ipClashes(d: Device, all: Device[]): Device[] {
  if (d.status === "retired") return [];
  const mine = ipsOf(d);
  if (!mine.size) return [];
  return all.filter((o) => o.status !== "retired" && !sameCluster(d, o) && [...ipsOf(o)].some((ip) => mine.has(ip)));
}

/** Nome proposto per il cluster HA di due o più apparati: la parte comune degli hostname (FW-MI-01 + FW-MI-02 → FW-MI). */
export function suggestClusterName(devs: Device[]): string {
  const existing = devs.find((x) => x.haCluster.trim())?.haCluster.trim();
  if (existing) return existing;
  const names = devs.map((x) => x.name.trim()).filter(Boolean);
  if (!names.length) return "HA";
  let p = names[0];
  for (const n of names.slice(1)) while (p && !n.toLowerCase().startsWith(p.toLowerCase())) p = p.slice(0, -1);
  p = p.replace(/[-_. ]*[0-9]*[ab]?$/i, "").replace(/[-_. ]+$/, "");
  return p.length >= 3 ? p : `${names[0]}-HA`;
}

/**
 * Gruppi di apparati che sembrano coppie HA non ancora dichiarate:
 * condividono un IP e sono dello stesso tipo, vendor e modello.
 */
export function haCandidates(all: Device[]): Device[][] {
  const live = all.filter((d) => d.status !== "retired");
  const parent = new Map(live.map((d) => [d.id, d.id]));
  const find = (x: string): string => (parent.get(x) === x ? x : find(parent.get(x)!));
  const twin = (a: Device, b: Device) => a.kind === b.kind && a.vendor.trim().toLowerCase() === b.vendor.trim().toLowerCase() && a.model.trim().toLowerCase() === b.model.trim().toLowerCase() && (a.projectId ?? "") === (b.projectId ?? "");
  for (let i = 0; i < live.length; i++)
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      if (sameCluster(a, b) || !twin(a, b)) continue;
      // già in cluster diversi: è una scelta esplicita, non si propone
      if (a.haCluster.trim() && b.haCluster.trim()) continue;
      const ia = ipsOf(a);
      if ([...ipsOf(b)].some((ip) => ia.has(ip))) parent.set(find(a.id), find(b.id));
    }
  const full = new Map<string, Device[]>();
  for (const d of live) full.set(find(d.id), [...(full.get(find(d.id)) ?? []), d]);
  return [...full.values()].filter((g) => g.length > 1);
}

export function deviceWarnings(d: Device, all: Device[], today: string): string[] {
  const w: string[] = [];
  if (d.mgmtIp.trim() && !isIPv4(d.mgmtIp) && !isIPv6(d.mgmtIp)) w.push("IP di gestione non valido");
  const others = all.filter((o) => o.id !== d.id && o.status !== "retired");
  // apparati dello stesso cluster HA possono condividere gli indirizzi
  const outside = others.filter((o) => !sameCluster(d, o));
  if (d.mgmtIp.trim() && d.status !== "retired" && outside.some((o) => o.mgmtIp.trim() && ipOnly(o.mgmtIp) === ipOnly(d.mgmtIp))) w.push("IP di gestione già usato da un altro dispositivo");
  if (d.status !== "retired") {
    const mine = d.interfaces.map((i) => ipOnly(i.ip)).filter(Boolean);
    const theirs = new Set(outside.flatMap((o) => [ipOnly(o.mgmtIp), ...o.interfaces.map((i) => ipOnly(i.ip))]).filter(Boolean));
    const dup = mine.filter((ip) => theirs.has(ip));
    if (dup.length) w.push(`IP già usati da altri dispositivi: ${[...new Set(dup)].join(", ")}`);
    if (d.interfaces.some((i) => i.ip.trim() && !isIPv4(i.ip) && !isIPv6(i.ip))) w.push("Una interfaccia ha un IP non valido");
  }
  if (d.name.trim() && others.some((o) => o.name.trim().toLowerCase() === d.name.trim().toLowerCase())) w.push("Hostname duplicato");
  if (d.serial.trim() && others.some((o) => o.serial.trim().toLowerCase() === d.serial.trim().toLowerCase())) w.push("Numero di serie duplicato");
  if (d.supportUntil && d.status !== "retired") {
    if (d.supportUntil < today) w.push("Supporto scaduto");
  }
  return w;
}

/** Ordinamento naturale degli IP (10.0.0.9 prima di 10.0.0.10). */
export function ipKey(v: string): string {
  const ip = ipOnly(v);
  if (!isIPv4(ip)) return "~" + ip;
  return ip
    .split(".")
    .map((x) => x.padStart(3, "0"))
    .join(".");
}

// ---------------------------------------------------------------- CSV

export const CSV_COLUMNS: { key: keyof Device; label: string }[] = [
  { key: "name", label: "Hostname" },
  { key: "kind", label: "Tipo" },
  { key: "status", label: "Stato" },
  { key: "vendor", label: "Vendor" },
  { key: "model", label: "Modello" },
  { key: "serial", label: "Seriale" },
  { key: "mgmtIp", label: "IP gestione" },
  { key: "interfaces", label: "Interfacce" },
  { key: "vlans", label: "VLAN" },
  { key: "firmware", label: "Firmware" },
  { key: "location", label: "Sede/Rack" },
  { key: "role", label: "Ruolo" },
  { key: "haCluster", label: "Cluster HA" },
  { key: "url", label: "URL" },
  { key: "supportUntil", label: "Fine supporto" },
  { key: "projectId", label: "Progetto" },
  { key: "notes", label: "Note" },
];

const cell = (v: string, sep: string) => (/["\n\r]/.test(v) || v.includes(sep) ? `"${v.replace(/"/g, '""')}"` : v);

/** CSV per Excel italiano: separatore «;» e BOM UTF-8. */
export function devicesToCsv(devices: Device[], projectName: (id?: string) => string, withPasswords = false): string {
  const sep = ";";
  const credCols = withPasswords ? ["Utente SSH", "Password SSH", "Porta SSH"] : ["Utente SSH", "Porta SSH"];
  const statusLabel = (k: DeviceStatus) => DEVICE_STATUS.find((x) => x.id === k)?.label ?? k;
  const rows = devices.map((d) =>
    CSV_COLUMNS.map(({ key }) => {
      const v = key === "kind" ? kindLabel(d.kind) : key === "status" ? statusLabel(d.status) : key === "projectId" ? projectName(d.projectId) : key === "interfaces" ? ifaceListText(d.interfaces) : String(d[key] ?? "");
      return cell(v, sep);
    })
      .concat(
        (() => {
          const c = d.credentials.find((x) => x.kind === "ssh");
          return (withPasswords ? [c?.username ?? "", c?.password ?? "", c?.port ? String(c.port) : ""] : [c?.username ?? "", c?.port ? String(c.port) : ""]).map((v) => cell(v, sep));
        })(),
      )
      .join(sep),
  );
  return "\ufeff" + [[...CSV_COLUMNS.map((c) => c.label), ...credCols].join(sep), ...rows].join("\r\n") + "\r\n";
}

/** Legge un CSV (separatore «;», «,» o tab, con virgolette). */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const first = t.split(/\r?\n/, 1)[0] ?? "";
  const sep = [";", "\t", ","].map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') (cur += '"'), i++;
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) row.push(cur), (cur = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      row.push(cur);
      cur = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const CRED_ALIASES: Record<string, "user" | "pass" | "port"> = {
  "utente ssh": "user", utente: "user", username: "user", user: "user", "ssh user": "user",
  "password ssh": "pass", password: "pass", "ssh password": "pass",
  "porta ssh": "port", "ssh port": "port", porta: "port",
};

const HEADER_ALIASES: Record<string, keyof Device> = {
  hostname: "name", nome: "name", name: "name", device: "name", dispositivo: "name",
  tipo: "kind", type: "kind", stato: "status", status: "status",
  vendor: "vendor", produttore: "vendor", marca: "vendor",
  modello: "model", model: "model", seriale: "serial", serial: "serial", "serial number": "serial", sn: "serial", "numero di serie": "serial",
  "ip gestione": "mgmtIp", ip: "mgmtIp", "mgmt ip": "mgmtIp", "management ip": "mgmtIp", "indirizzo ip": "mgmtIp",
  "altri ip": "interfaces", interfacce: "interfaces", interfaces: "interfaces", indirizzi: "interfaces", vlan: "vlans", vlans: "vlans", firmware: "firmware", versione: "firmware", os: "firmware", version: "firmware",
  "sede/rack": "location", sede: "location", rack: "location", location: "location", posizione: "location",
  ruolo: "role", role: "role", "cluster ha": "haCluster", cluster: "haCluster", ha: "haCluster", "ha cluster": "haCluster", url: "url", "fine supporto": "supportUntil", eos: "supportUntil", "end of support": "supportUntil",
  progetto: "projectId", project: "projectId", note: "notes", notes: "notes",
};

const KIND_WORDS: [RegExp, BuiltinKind][] = [
  [/firewall|fortigate|palo|asa|fw/i, "firewall"],
  [/switch|sw\b|catalyst|nexus|aruba cx/i, "switch"],
  [/router|isr|asr|mx\d/i, "router"],
  [/access ?point|\bap\b/i, "ap"],
  [/controller|wlc/i, "wlc"],
  [/server|vm|esx|host/i, "server"],
  [/storage|nas|san/i, "storage"],
];

/** Categoria da un testo libero (nome o id della categoria, oppure parole come «FortiGate», «Catalyst»). */
export function kindFromText(text: string, model = ""): DeviceKind {
  const t = text.trim().toLowerCase();
  const exact = kinds.find((k) => k.label.toLowerCase() === t || k.id === t);
  if (exact) return exact.id;
  const guess = KIND_WORDS.find(([re]) => re.test(`${text} ${model}`))?.[1];
  return guess && kinds.some((k) => k.id === guess) ? guess : "other";
}

/** Converte le righe CSV in dispositivi (intestazioni in italiano o inglese, ordine libero). */
export function devicesFromCsv(text: string, projectIdByName: (name: string) => string | undefined): Partial<Device>[] {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => HEADER_ALIASES[h.trim().toLowerCase()]);
  if (!header.includes("name") && !header.includes("mgmtIp")) return [];
  const credHeader = rows[0].map((h) => CRED_ALIASES[h.trim().toLowerCase()]);
  return rows.slice(1).map((r) => {
    const d: Record<string, string> = {};
    header.forEach((k, i) => k && r[i] !== undefined && (d[k] = r[i].trim()));
    const cred: Record<string, string> = {};
    credHeader.forEach((k, i) => k && r[i] !== undefined && r[i].trim() && (cred[k] = r[i].trim()));
    const credentials: DeviceCredential[] = cred.user || cred.pass ? [{ id: newId(), label: "", kind: "ssh", username: cred.user ?? "", password: cred.pass ?? "", port: Number(cred.port) || 22, notes: "" }] : [];
    const interfaces = d.interfaces ? parseIfaceList(d.interfaces) : undefined;
    delete d.interfaces;
    const kind = kindFromText(d.kind ?? "", d.model ?? "");
    const status = DEVICE_STATUS.find((k) => k.label.toLowerCase() === (d.status ?? "").toLowerCase() || k.id === d.status)?.id ?? "active";
    let supportUntil = d.supportUntil;
    const it = supportUntil && /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(supportUntil);
    if (it) supportUntil = `${it[3]}-${it[2].padStart(2, "0")}-${it[1].padStart(2, "0")}`;
    return { ...d, kind, status, supportUntil, projectId: d.projectId ? projectIdByName(d.projectId) : undefined, ...(interfaces ? { interfaces } : {}), ...(credentials.length ? { credentials } : {}) } as Partial<Device>;
  });
}

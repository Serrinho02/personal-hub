/**
 * IPAM leggero: sottoreti definite (per progetto) + indirizzi usati dalle interfacce dei dispositivi.
 * Calcola occupazione, indirizzi liberi, conflitti e sottoreti «scoperte» (usate ma non definite).
 */
import { nowLocal } from "./dates";
import { deviceAddresses, ipOwner, type Device, type IfaceRole } from "./devices";
import { newId } from "./ids";
import { cidr as fmtCidr, inSubnet, ipv4, maskOf, parseIPv4, subnetInfo } from "./subnet";
import type { Base } from "./types";

export interface IpSubnet extends Base {
  /** rete, es. 10.20.0.0/24 */
  cidr: string;
  name: string;
  vlan: string;
  gateway: string;
  /** intervallo DHCP, es. 10.20.0.100-10.20.0.199 */
  dhcp: string;
  description: string;
  projectId?: string;
  /** indirizzi riservati a mano: «10.20.0.250 stampante» per riga */
  reserved: string;
}

const s = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

export function normalizeSubnet(raw: Record<string, unknown>): IpSubnet {
  return {
    id: s(raw.id),
    rev: typeof raw.rev === "number" ? raw.rev : 0,
    createdAt: s(raw.createdAt),
    updatedAt: s(raw.updatedAt),
    cidr: s(raw.cidr),
    name: s(raw.name),
    vlan: s(raw.vlan),
    gateway: s(raw.gateway),
    dhcp: s(raw.dhcp),
    description: s(raw.description),
    projectId: typeof raw.projectId === "string" && raw.projectId ? raw.projectId : undefined,
    reserved: s(raw.reserved),
  };
}

export function blankSubnet(partial: Partial<IpSubnet> = {}): IpSubnet {
  const now = nowLocal();
  return normalizeSubnet({ id: newId(), rev: 0, createdAt: now, updatedAt: now, ...partial } as Record<string, unknown>);
}

/** «10.0.0.5/24» → { ip, prefix }; senza prefisso → /32. */
export function parseHostCidr(v: string): { ip: number; prefix: number } | null {
  const m = /^\s*(\d{1,3}(?:\.\d{1,3}){3})(?:\s*\/\s*(\d{1,2}))?\s*$/.exec(v);
  if (!m) return null;
  const ip = parseIPv4(m[1]);
  if (ip === null) return null;
  const prefix = m[2] === undefined ? 32 : Number(m[2]);
  return prefix <= 32 ? { ip, prefix } : null;
}

/** Rete normalizzata di una sottorete scritta dall'utente (anche con host bits: 10.0.0.5/24 → 10.0.0.0/24). */
export function parseNet(v: string): { network: number; prefix: number } | null {
  const p = parseHostCidr(v);
  if (!p) return null;
  return { network: (p.ip & maskOf(p.prefix)) >>> 0, prefix: p.prefix };
}

export interface IpUse {
  ip: number;
  deviceId?: string;
  deviceName: string;
  iface: string;
  role: IfaceRole | "gateway" | "reserved";
  vlan: string;
  peer: string;
  prefix?: number;
  /** dispositivo o cluster HA che possiede l'indirizzo (stesso proprietario: nessun conflitto) */
  owner?: string;
}

export interface SubnetReport {
  subnet?: IpSubnet;
  /** sottorete non definita ma usata dalle interfacce */
  discovered: boolean;
  network: number;
  prefix: number;
  cidr: string;
  usable: number;
  first: number;
  last: number;
  uses: IpUse[];
  /** indirizzi usati da più di un'interfaccia */
  conflicts: number[];
  used: number;
  free: number;
  /** intervalli liberi tra first e last (escluso DHCP) */
  freeRanges: { from: number; to: number }[];
  dhcp?: { from: number; to: number };
  /** IP fuori rete o prefisso diverso da quello della sottorete */
  mismatches: IpUse[];
}

const parseRange = (v: string, network: number, prefix: number): { from: number; to: number } | undefined => {
  const m = /^\s*(\d{1,3}(?:\.\d{1,3}){3})\s*[-–]\s*(\d{1,3}(?:\.\d{1,3}){3}|\d{1,3})\s*$/.exec(v);
  if (!m) return undefined;
  const a = parseIPv4(m[1]);
  const b = /^\d{1,3}$/.test(m[2]) ? (a !== null ? ((a & 0xffffff00) | Number(m[2])) >>> 0 : null) : parseIPv4(m[2]);
  if (a === null || b === null || a > b || !inSubnet(a, network, prefix) || !inSubnet(b, network, prefix)) return undefined;
  return { from: a, to: b };
};

/** Tutti gli indirizzi usati dai dispositivi (non dismessi). */
export function collectUses(devices: Device[]): (IpUse & { prefix: number })[] {
  const out: (IpUse & { prefix: number })[] = [];
  for (const d of devices) {
    if (d.status === "retired") continue;
    for (const a of deviceAddresses(d)) {
      const p = parseHostCidr(a.ip);
      if (!p) continue;
      out.push({ ip: p.ip, prefix: p.prefix, deviceId: d.id, deviceName: d.name || ipv4(p.ip), owner: ipOwner(d), iface: a.label, role: a.role, vlan: a.vlan, peer: a.peer });
    }
  }
  return out;
}

/** Rapporto per ogni sottorete definita più quelle scoperte dagli indirizzi delle interfacce. */
export function ipamReport(subnets: IpSubnet[], devices: Device[]): SubnetReport[] {
  const uses = collectUses(devices);
  const defined = subnets
    .map((sn) => ({ sn, net: parseNet(sn.cidr) }))
    .filter((x): x is { sn: IpSubnet; net: { network: number; prefix: number } } => !!x.net)
    // dalla più specifica: un IP va nella sottorete più piccola che lo contiene
    .sort((a, b) => b.net.prefix - a.net.prefix);
  const buckets = new Map<string, { sn?: IpSubnet; network: number; prefix: number; uses: IpUse[]; discovered: boolean }>();
  for (const { sn, net } of defined) buckets.set(sn.id, { sn, network: net.network, prefix: net.prefix, uses: [], discovered: false });
  for (const u of uses) {
    const hit = defined.find(({ net }) => inSubnet(u.ip, net.network, net.prefix));
    if (hit) {
      buckets.get(hit.sn.id)!.uses.push(u);
      continue;
    }
    // non coperto: sottorete scoperta dal prefisso dell'interfaccia (o /24 se manca)
    const prefix = u.prefix < 32 ? u.prefix : 24;
    const network = (u.ip & maskOf(prefix)) >>> 0;
    const key = `auto:${network}/${prefix}`;
    if (!buckets.has(key)) buckets.set(key, { network, prefix, uses: [], discovered: true });
    buckets.get(key)!.uses.push(u);
  }
  const reports: SubnetReport[] = [];
  for (const b of buckets.values()) {
    const info = subnetInfo(b.network, b.prefix);
    const all: IpUse[] = [...b.uses];
    // gateway e riservati della sottorete definita
    if (b.sn) {
      const gw = parseIPv4(b.sn.gateway.trim());
      if (gw !== null && inSubnet(gw, b.network, b.prefix) && !all.some((u) => u.ip === gw)) all.push({ ip: gw, deviceName: "Gateway", iface: "", role: "gateway", vlan: b.sn.vlan, peer: "" });
      for (const line of b.sn.reserved.split(/\n/)) {
        const m = /^\s*(\d{1,3}(?:\.\d{1,3}){3})\s*(.*)$/.exec(line);
        const ip = m ? parseIPv4(m[1]) : null;
        if (ip !== null && inSubnet(ip, b.network, b.prefix) && !all.some((u) => u.ip === ip)) all.push({ ip, deviceName: m![2].trim() || "Riservato", iface: "", role: "reserved", vlan: "", peer: "" });
      }
    }
    all.sort((x, y) => x.ip - y.ip);
    const conflicts = conflictIps(all);
    const dhcp = b.sn?.dhcp ? parseRange(b.sn.dhcp, b.network, b.prefix) : undefined;
    const usedSet = new Set(all.filter((u) => u.ip >= info.firstHost && u.ip <= info.lastHost).map((u) => u.ip));
    const freeRanges: { from: number; to: number }[] = [];
    // per reti grandi si calcolano gli intervalli liberi senza scorrere tutti gli indirizzi
    const blocked = [...usedSet].sort((x, y) => x - y);
    const holes: { from: number; to: number }[] = [];
    let cur = info.firstHost;
    const cut = (from: number, to: number) => {
      if (from > to) return;
      if (dhcp && !(to < dhcp.from || from > dhcp.to)) {
        if (from < dhcp.from) holes.push({ from, to: dhcp.from - 1 });
        if (to > dhcp.to) holes.push({ from: dhcp.to + 1, to });
      } else holes.push({ from, to });
    };
    for (const ip of blocked) {
      cut(cur, ip - 1);
      cur = ip + 1;
    }
    cut(cur, info.lastHost);
    freeRanges.push(...holes);
    const free = freeRanges.reduce((a, r) => a + (r.to - r.from + 1), 0);
    const mismatches = b.sn ? b.uses.filter((u) => u.prefix !== undefined && u.prefix !== 32 && u.prefix !== b.prefix) : [];
    reports.push({
      subnet: b.sn,
      discovered: b.discovered,
      network: b.network,
      prefix: b.prefix,
      cidr: fmtCidr(b.network, b.prefix),
      usable: info.usable,
      first: info.firstHost,
      last: info.lastHost,
      uses: all,
      conflicts,
      used: usedSet.size,
      free,
      freeRanges,
      dhcp,
      mismatches,
    });
  }
  return reports.sort((a, b) => a.network - b.network || a.prefix - b.prefix);
}

/** Primo indirizzo libero della sottorete (fuori DHCP), o null. */
export const firstFree = (r: SubnetReport): number | null => r.freeRanges[0]?.from ?? null;

/** IP usati da più «proprietari» distinti (lo stesso apparato o cluster HA non fa conflitto con sé stesso). */
function conflictIps(uses: IpUse[]): number[] {
  const owners = new Map<number, Set<string>>();
  uses.forEach((u, i) => {
    const set = owners.get(u.ip) ?? new Set<string>();
    set.add(u.owner ?? `${u.role}:${i}`);
    owners.set(u.ip, set);
  });
  return [...owners.entries()].filter(([, s]) => s.size > 1).map(([ip]) => ip);
}

/** Tutti gli IP duplicati tra i dispositivi (anche fuori dalle sottoreti definite), esclusi quelli condivisi in HA. */
export function duplicateIps(devices: Device[]): Map<number, IpUse[]> {
  const uses = collectUses(devices);
  const bad = new Set(conflictIps(uses));
  const m = new Map<number, IpUse[]>();
  for (const u of uses) if (bad.has(u.ip)) m.set(u.ip, [...(m.get(u.ip) ?? []), u]);
  return m;
}

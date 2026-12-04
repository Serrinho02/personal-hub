/**
 * Calcoli di rete: IPv4 (subnet, subnetting, VLSM, aggregazione, intervalli) e IPv6.
 * Tutto locale e senza dipendenze; IPv4 su interi a 32 bit senza segno, IPv6 su BigInt.
 */

// ------------------------------------------------------------------ IPv4: conversioni

export function parseIPv4(s: string): number | null {
  const m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\s*$/.exec(s);
  if (!m) return null;
  const o = m.slice(1).map(Number);
  if (o.some((x) => x > 255)) return null;
  return ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
}

export const ipv4 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
export const maskOf = (prefix: number) => (prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0);
export const wildcardOf = (prefix: number) => ~maskOf(prefix) >>> 0;
export const blockSize = (prefix: number) => 2 ** (32 - prefix);

/** Prefisso da una maschera (255.255.255.0) o da una wildcard (0.0.0.255); null se non contigua. */
export function prefixFromMask(mask: number): number | null {
  for (let p = 0; p <= 32; p++) if (maskOf(p) === mask) return p;
  for (let p = 0; p <= 32; p++) if (wildcardOf(p) === mask) return p;
  return null;
}

export const toBinary = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].map((o) => o.toString(2).padStart(8, "0")).join(".");

export interface CidrInput {
  ip: number;
  prefix: number;
  /** il prefisso non era indicato: si è usata la classe */
  implicit?: boolean;
}

export function classfulPrefix(ip: number): number {
  const a = ip >>> 24;
  return a < 128 ? 8 : a < 192 ? 16 : a < 224 ? 24 : 32;
}

/** Accetta «10.1.2.3/24», «10.1.2.3 255.255.255.0», «10.1.2.3/255.255.255.0», «10.1.2.3 /24», «10.1.2.3». */
export function parseCidr(input: string): CidrInput | null {
  const s = input.trim();
  const m = /^(\d{1,3}(?:\.\d{1,3}){3})\s*(?:(?:\/|\s)\s*(\S+))?$/.exec(s);
  if (!m) return null;
  const ip = parseIPv4(m[1]);
  if (ip === null) return null;
  if (!m[2]) return { ip, prefix: classfulPrefix(ip), implicit: true };
  const rest = m[2].replace(/^\//, "");
  if (/^\d{1,2}$/.test(rest)) {
    const p = Number(rest);
    return p <= 32 ? { ip, prefix: p } : null;
  }
  const mask = parseIPv4(rest);
  if (mask === null) return null;
  const p = prefixFromMask(mask);
  return p === null ? null : { ip, prefix: p };
}

// ------------------------------------------------------------------ IPv4: informazioni su una subnet

export type AddressKind =
  | "privato (RFC 1918)"
  | "pubblico"
  | "loopback"
  | "link-local (APIPA)"
  | "multicast"
  | "CGNAT (RFC 6598)"
  | "documentazione (RFC 5737)"
  | "riservato"
  | "broadcast limitato"
  | "questa rete"
  | "benchmark (RFC 2544)";

const RANGES: [string, number, AddressKind][] = [
  ["0.0.0.0", 8, "questa rete"],
  ["10.0.0.0", 8, "privato (RFC 1918)"],
  ["100.64.0.0", 10, "CGNAT (RFC 6598)"],
  ["127.0.0.0", 8, "loopback"],
  ["169.254.0.0", 16, "link-local (APIPA)"],
  ["172.16.0.0", 12, "privato (RFC 1918)"],
  ["192.0.2.0", 24, "documentazione (RFC 5737)"],
  ["192.168.0.0", 16, "privato (RFC 1918)"],
  ["198.18.0.0", 15, "benchmark (RFC 2544)"],
  ["198.51.100.0", 24, "documentazione (RFC 5737)"],
  ["203.0.113.0", 24, "documentazione (RFC 5737)"],
  ["224.0.0.0", 4, "multicast"],
  ["255.255.255.255", 32, "broadcast limitato"],
  ["240.0.0.0", 4, "riservato"],
];

export function addressKind(ip: number): AddressKind {
  for (const [net, p, kind] of RANGES) if (((ip & maskOf(p)) >>> 0) === parseIPv4(net)) return kind;
  return "pubblico";
}

export function addressClass(ip: number): "A" | "B" | "C" | "D" | "E" {
  const a = ip >>> 24;
  return a < 128 ? "A" : a < 192 ? "B" : a < 224 ? "C" : a < 240 ? "D" : "E";
}

export interface SubnetInfo {
  ip: number;
  prefix: number;
  network: number;
  broadcast: number;
  firstHost: number;
  lastHost: number;
  /** indirizzi totali del blocco */
  total: number;
  /** host utilizzabili (/31 = 2 punto-punto, /32 = 1) */
  usable: number;
  mask: number;
  wildcard: number;
  cls: ReturnType<typeof addressClass>;
  kind: AddressKind;
  /** l'indirizzo scritto è l'indirizzo di rete / broadcast */
  isNetwork: boolean;
  isBroadcast: boolean;
}

export function subnetInfo(ip: number, prefix: number): SubnetInfo {
  const mask = maskOf(prefix);
  const network = (ip & mask) >>> 0;
  const broadcast = (network | wildcardOf(prefix)) >>> 0;
  const total = blockSize(prefix);
  const firstHost = prefix >= 31 ? network : network + 1;
  const lastHost = prefix >= 31 ? broadcast : broadcast - 1;
  const usable = prefix === 32 ? 1 : prefix === 31 ? 2 : total - 2;
  return {
    ip,
    prefix,
    network,
    broadcast,
    firstHost,
    lastHost,
    total,
    usable,
    mask,
    wildcard: wildcardOf(prefix),
    cls: addressClass(ip),
    kind: addressKind(ip),
    isNetwork: prefix < 31 && ip === network,
    isBroadcast: prefix < 31 && ip === broadcast,
  };
}

export const reversePtr = (ip: number) => `${[ip & 255, (ip >>> 8) & 255, (ip >>> 16) & 255, ip >>> 24].join(".")}.in-addr.arpa`;
export const toHex = (n: number) => "0x" + n.toString(16).toUpperCase().padStart(8, "0");
export const cidr = (net: number, prefix: number) => `${ipv4(net)}/${prefix}`;
export const inSubnet = (ip: number, network: number, prefix: number) => ((ip & maskOf(prefix)) >>> 0) === ((network & maskOf(prefix)) >>> 0);

// ------------------------------------------------------------------ IPv4: subnetting a dimensione fissa

export interface Subnet {
  network: number;
  prefix: number;
}

/** Prefisso necessario per avere almeno `n` subnet partendo da `prefix`. */
export const prefixForCount = (prefix: number, n: number) => prefix + Math.ceil(Math.log2(Math.max(1, n)));
/** Prefisso più lungo che offre almeno `hosts` host utilizzabili. */
export function prefixForHosts(hosts: number): number {
  if (hosts <= 1) return 32;
  if (hosts === 2) return 31;
  for (let p = 30; p >= 0; p--) if (blockSize(p) - 2 >= hosts) return p;
  return -1;
}

/** Divide `network/prefix` in subnet `/newPrefix`; restituisce al massimo `limit` subnet più il totale. */
export function splitNetwork(network: number, prefix: number, newPrefix: number, limit = 4096): { total: number; subnets: Subnet[] } {
  if (newPrefix < prefix || newPrefix > 32) return { total: 0, subnets: [] };
  const base = (network & maskOf(prefix)) >>> 0;
  const total = 2 ** (newPrefix - prefix);
  const size = blockSize(newPrefix);
  const subnets: Subnet[] = [];
  for (let i = 0; i < Math.min(total, limit); i++) subnets.push({ network: base + i * size, prefix: newPrefix });
  return { total, subnets };
}

// ------------------------------------------------------------------ IPv4: VLSM

export interface VlsmRequest {
  name: string;
  hosts: number;
}
export interface VlsmAllocation extends VlsmRequest, Subnet {
  usable: number;
}
export interface VlsmResult {
  allocations: VlsmAllocation[];
  /** richieste che non entrano nello spazio disponibile */
  failed: VlsmRequest[];
  used: number;
  free: Subnet[];
}

/** Assegna le subnet dalla più grande alla più piccola, ognuna allineata al proprio blocco. */
export function vlsm(network: number, prefix: number, requests: VlsmRequest[]): VlsmResult {
  const base = (network & maskOf(prefix)) >>> 0;
  const end = base + blockSize(prefix);
  const sorted = requests.map((r, i) => ({ ...r, i })).filter((r) => r.hosts > 0).sort((a, b) => b.hosts - a.hosts || a.i - b.i);
  let cursor = base;
  const allocations: VlsmAllocation[] = [];
  const failed: VlsmRequest[] = [];
  for (const r of sorted) {
    const p = prefixForHosts(r.hosts);
    if (p < prefix) {
      failed.push({ name: r.name, hosts: r.hosts });
      continue;
    }
    const size = blockSize(p);
    const start = Math.ceil((cursor - base) / size) * size + base;
    if (start + size > end) {
      failed.push({ name: r.name, hosts: r.hosts });
      continue;
    }
    allocations.push({ name: r.name, hosts: r.hosts, network: start, prefix: p, usable: subnetInfo(start, p).usable });
    cursor = start + size;
  }
  const used = allocations.reduce((s, a) => s + blockSize(a.prefix), 0);
  return { allocations, failed, used, free: cursor < end ? rangeToCidrs(cursor, end - 1) : [] };
}

// ------------------------------------------------------------------ IPv4: intervalli e aggregazione

/** Il minor numero di blocchi CIDR che coprono esattamente [start, end]. */
export function rangeToCidrs(start: number, end: number): Subnet[] {
  const out: Subnet[] = [];
  let cur = start;
  while (cur <= end) {
    let size = cur === 0 ? 2 ** 32 : 2 ** Math.min(32, countTrailingZeros(cur));
    while (cur + size - 1 > end) size /= 2;
    out.push({ network: cur, prefix: 32 - Math.log2(size) });
    cur += size;
    if (cur > 0xffffffff) break;
  }
  return out;
}

function countTrailingZeros(n: number): number {
  if (n === 0) return 32;
  let c = 0;
  while ((n & 1) === 0) {
    n >>>= 1;
    c++;
  }
  return c;
}

/** Aggregazione esatta: unisce subnet adiacenti e rimuove quelle contenute in altre. */
export function aggregate(nets: Subnet[]): Subnet[] {
  const ranges = nets
    .map((n) => {
      const s = (n.network & maskOf(n.prefix)) >>> 0;
      return [s, s + blockSize(n.prefix) - 1] as [number, number];
    })
    .sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1] + 1) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  return merged.flatMap(([s, e]) => rangeToCidrs(s, e));
}

/** Unica route riassuntiva che contiene tutte le subnet (può includere spazio in più). */
export function summarize(nets: Subnet[]): Subnet | null {
  if (!nets.length) return null;
  let lo = 0xffffffff,
    hi = 0;
  for (const n of nets) {
    const s = (n.network & maskOf(n.prefix)) >>> 0;
    lo = Math.min(lo, s);
    hi = Math.max(hi, s + blockSize(n.prefix) - 1);
  }
  let p = 32;
  while (p > 0 && ((lo & maskOf(p)) >>> 0) + blockSize(p) - 1 < hi) p--;
  while (p > 0 && ((lo & maskOf(p)) >>> 0) !== ((hi & maskOf(p)) >>> 0)) p--;
  return { network: (lo & maskOf(p)) >>> 0, prefix: p };
}

/** Elenco di reti scritte una per riga o separate da virgole/spazi. */
export function parseNetList(text: string): { nets: Subnet[]; errors: string[] } {
  const nets: Subnet[] = [];
  const errors: string[] = [];
  for (const tok of text.split(/[\n,;]+/).map((t) => t.trim()).filter(Boolean)) {
    const c = parseCidr(tok);
    if (!c || c.implicit) errors.push(tok);
    else nets.push({ network: (c.ip & maskOf(c.prefix)) >>> 0, prefix: c.prefix });
  }
  return { nets, errors };
}

// ------------------------------------------------------------------ IPv6

export function parseIPv6(input: string): bigint | null {
  let s = input.trim().toLowerCase();
  if (!s || /[^0-9a-f:.]/.test(s)) return null;
  // IPv4 finale (::ffff:192.168.1.1)
  const v4 = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (v4) {
    const n = parseIPv4(v4[1]);
    if (n === null) return null;
    s = s.slice(0, -v4[1].length) + ((n >>> 16).toString(16) + ":" + (n & 0xffff).toString(16));
  }
  const dbl = s.split("::");
  if (dbl.length > 2) return null;
  const head = dbl[0] ? dbl[0].split(":") : [];
  const tail = dbl.length === 2 && dbl[1] ? dbl[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (dbl.length === 1 ? head.length !== 8 : missing < 1) return null;
  const groups = [...head, ...Array(dbl.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.reduce((acc, g) => (acc << 16n) | BigInt(parseInt(g, 16)), 0n);
}

export function expandIPv6(n: bigint): string {
  const g: string[] = [];
  for (let i = 7; i >= 0; i--) g.push(((n >> BigInt(i * 16)) & 0xffffn).toString(16).padStart(4, "0"));
  return g.join(":");
}

/** Forma compressa secondo RFC 5952 (minuscole, «::» sulla sequenza di zeri più lunga, almeno due gruppi). */
export function compressIPv6(n: bigint): string {
  const g = expandIPv6(n)
    .split(":")
    .map((x) => x.replace(/^0+(?=.)/, ""));
  let best = -1,
    bestLen = 0;
  for (let i = 0; i < 8; ) {
    if (g[i] !== "0") {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && g[j] === "0") j++;
    if (j - i > bestLen && j - i >= 2) {
      best = i;
      bestLen = j - i;
    }
    i = j;
  }
  if (best < 0) return g.join(":");
  return `${g.slice(0, best).join(":")}::${g.slice(best + bestLen).join(":")}`;
}

const mask6 = (p: number) => (p === 0 ? 0n : ((1n << 128n) - 1n) ^ ((1n << BigInt(128 - p)) - 1n));

export function parseCidr6(input: string): { ip: bigint; prefix: number } | null {
  const m = /^\s*([^/\s]+)\s*(?:\/\s*(\d{1,3}))?\s*$/.exec(input);
  if (!m) return null;
  const ip = parseIPv6(m[1]);
  const prefix = m[2] === undefined ? 64 : Number(m[2]);
  if (ip === null || prefix > 128) return null;
  return { ip, prefix };
}

export function ipv6Kind(ip: bigint): string {
  const top = (p: number, v: string) => (ip & mask6(p)) === parseIPv6(v);
  if (ip === 0n) return "non specificato";
  if (ip === 1n) return "loopback";
  if (top(96, "::ffff:0:0")) return "IPv4 mappato";
  if (top(10, "fe80::")) return "link-local";
  if (top(7, "fc00::")) return "unique local (ULA)";
  if (top(8, "ff00::")) return "multicast";
  if (top(32, "2001:db8::")) return "documentazione";
  if (top(16, "2002::")) return "6to4";
  if (top(3, "2000::")) return "global unicast";
  return "riservato";
}

export interface Subnet6Info {
  ip: bigint;
  prefix: number;
  network: bigint;
  last: bigint;
  total: bigint;
  kind: string;
  /** quante /64 contiene (0 se il prefisso è più lungo di /64) */
  slash64: bigint;
}

export function subnet6Info(ip: bigint, prefix: number): Subnet6Info {
  const network = ip & mask6(prefix);
  const total = 1n << BigInt(128 - prefix);
  return { ip, prefix, network, last: network + total - 1n, total, kind: ipv6Kind(ip), slash64: prefix <= 64 ? 1n << BigInt(64 - prefix) : 0n };
}

export function split6(network: bigint, prefix: number, newPrefix: number, limit = 256): { total: bigint; subnets: bigint[] } {
  if (newPrefix < prefix || newPrefix > 128) return { total: 0n, subnets: [] };
  const base = network & mask6(prefix);
  const total = 1n << BigInt(newPrefix - prefix);
  const size = 1n << BigInt(128 - newPrefix);
  const subnets: bigint[] = [];
  for (let i = 0n; i < total && i < BigInt(limit); i++) subnets.push(base + i * size);
  return { total, subnets };
}

export function reversePtr6(ip: bigint): string {
  return expandIPv6(ip).replace(/:/g, "").split("").reverse().join(".") + ".ip6.arpa";
}

/** 340282366920938463463374607431768211456 → «3,4 × 10^38» quando è troppo lungo. */
export function formatBig(n: bigint): string {
  const s = n.toString();
  if (s.length <= 15) return Number(n).toLocaleString("it-IT");
  return `${s[0]},${s.slice(1, 3)} × 10^${s.length - 1}`;
}

/** Interfaccia EUI-64 da un MAC (es. per SLAAC). */
export function eui64(mac: string): string | null {
  const h = mac.toLowerCase().replace(/[^0-9a-f]/g, "");
  if (h.length !== 12) return null;
  const b = h.match(/../g)!.map((x) => parseInt(x, 16));
  b[0] ^= 0x02;
  const bytes = [...b.slice(0, 3), 0xff, 0xfe, ...b.slice(3)];
  const groups: string[] = [];
  for (let i = 0; i < 8; i += 2) groups.push(((bytes[i] << 8) | bytes[i + 1]).toString(16));
  return groups.join(":");
}

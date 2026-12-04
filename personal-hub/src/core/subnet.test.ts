import { describe, expect, it } from "vitest";
import {
  aggregate,
  cidr,
  compressIPv6,
  eui64,
  expandIPv6,
  ipv4,
  parseCidr,
  parseCidr6,
  parseIPv4,
  parseIPv6,
  prefixForCount,
  prefixForHosts,
  rangeToCidrs,
  reversePtr,
  reversePtr6,
  split6,
  splitNetwork,
  subnet6Info,
  subnetInfo,
  summarize,
  vlsm,
} from "./subnet";

const ip = (s: string) => parseIPv4(s)!;

describe("IPv4", () => {
  it("legge CIDR, maschera, wildcard e indirizzo senza prefisso", () => {
    expect(parseCidr("192.168.10.77/26")).toEqual({ ip: ip("192.168.10.77"), prefix: 26 });
    expect(parseCidr("192.168.10.77 255.255.255.192")?.prefix).toBe(26);
    expect(parseCidr("10.0.0.1/0.0.0.255")?.prefix).toBe(24);
    expect(parseCidr("172.16.5.4")).toMatchObject({ prefix: 16, implicit: true });
    expect(parseCidr("10.0.0.1/33")).toBeNull();
    expect(parseCidr("10.0.0.1 255.0.255.0")).toBeNull();
    expect(parseCidr("300.1.1.1/24")).toBeNull();
  });
  it("calcola rete, broadcast, host e tipo", () => {
    const s = subnetInfo(ip("192.168.10.77"), 26);
    expect([ipv4(s.network), ipv4(s.broadcast), ipv4(s.firstHost), ipv4(s.lastHost), s.usable, ipv4(s.mask), ipv4(s.wildcard)]).toEqual(["192.168.10.64", "192.168.10.127", "192.168.10.65", "192.168.10.126", 62, "255.255.255.192", "0.0.0.63"]);
    expect(s.kind).toBe("privato (RFC 1918)");
    expect(subnetInfo(ip("100.70.1.1"), 10).kind).toBe("CGNAT (RFC 6598)");
    expect(subnetInfo(ip("8.8.8.8"), 24).kind).toBe("pubblico");
    expect(subnetInfo(ip("10.0.0.0"), 31).usable).toBe(2);
    expect(subnetInfo(ip("10.0.0.5"), 32).usable).toBe(1);
    expect(subnetInfo(ip("0.0.0.0"), 0).total).toBe(2 ** 32);
    expect(reversePtr(ip("192.168.10.77"))).toBe("77.10.168.192.in-addr.arpa");
  });
  it("subnetting per numero di reti e di host", () => {
    expect(prefixForCount(24, 5)).toBe(27);
    expect(prefixForHosts(50)).toBe(26);
    expect(prefixForHosts(62)).toBe(26);
    expect(prefixForHosts(63)).toBe(25);
    const { total, subnets } = splitNetwork(ip("10.0.0.0"), 22, 24);
    expect(total).toBe(4);
    expect(subnets.map((s) => cidr(s.network, s.prefix))).toEqual(["10.0.0.0/24", "10.0.1.0/24", "10.0.2.0/24", "10.0.3.0/24"]);
    expect(splitNetwork(ip("10.0.0.0"), 8, 30, 10)).toMatchObject({ total: 4194304 });
  });
  it("VLSM", () => {
    const r = vlsm(ip("192.168.1.0"), 24, [
      { name: "Uffici", hosts: 50 },
      { name: "Server", hosts: 100 },
      { name: "WAN", hosts: 2 },
      { name: "Wi-Fi", hosts: 20 },
    ]);
    expect(r.allocations.map((a) => `${a.name} ${cidr(a.network, a.prefix)}`)).toEqual(["Server 192.168.1.0/25", "Uffici 192.168.1.128/26", "Wi-Fi 192.168.1.192/27", "WAN 192.168.1.224/31"]);
    expect(r.free.map((s) => cidr(s.network, s.prefix))).toEqual(["192.168.1.226/31", "192.168.1.228/30", "192.168.1.232/29", "192.168.1.240/28"]);
    expect(vlsm(ip("192.168.1.0"), 26, [{ name: "Troppo", hosts: 100 }]).failed).toHaveLength(1);
  });
  it("intervalli, aggregazione e riassunto", () => {
    expect(rangeToCidrs(ip("10.0.0.5"), ip("10.0.0.20")).map((s) => cidr(s.network, s.prefix))).toEqual(["10.0.0.5/32", "10.0.0.6/31", "10.0.0.8/29", "10.0.0.16/30", "10.0.0.20/32"]);
    const nets = ["10.1.0.0/24", "10.1.1.0/24", "10.1.2.0/24", "10.1.3.0/24", "10.1.2.128/25"].map((s) => {
      const c = parseCidr(s)!;
      return { network: c.ip, prefix: c.prefix };
    });
    expect(aggregate(nets).map((s) => cidr(s.network, s.prefix))).toEqual(["10.1.0.0/22"]);
    const s = summarize([
      { network: ip("172.16.4.0"), prefix: 24 },
      { network: ip("172.16.9.0"), prefix: 24 },
    ])!;
    expect(cidr(s.network, s.prefix)).toBe("172.16.0.0/20");
    expect(rangeToCidrs(0, 0xffffffff).map((s) => cidr(s.network, s.prefix))).toEqual(["0.0.0.0/0"]);
  });
});

describe("IPv6", () => {
  it("espande e comprime (RFC 5952)", () => {
    const n = parseIPv6("2001:0DB8:0000:0000:0008:0800:200C:417A")!;
    expect(compressIPv6(n)).toBe("2001:db8::8:800:200c:417a");
    expect(expandIPv6(parseIPv6("fe80::1")!)).toBe("fe80:0000:0000:0000:0000:0000:0000:0001");
    expect(compressIPv6(parseIPv6("2001:db8:0:1:1:1:1:1")!)).toBe("2001:db8:0:1:1:1:1:1");
    expect(compressIPv6(parseIPv6("::ffff:192.168.1.1")!)).toBe("::ffff:c0a8:101");
    expect(parseIPv6("1::2::3")).toBeNull();
    expect(parseIPv6("12345::")).toBeNull();
  });
  it("calcola la subnet e la divide", () => {
    const c = parseCidr6("2001:db8:abcd:12::1/48")!;
    const s = subnet6Info(c.ip, c.prefix);
    expect(compressIPv6(s.network)).toBe("2001:db8:abcd::");
    expect(compressIPv6(s.last)).toBe("2001:db8:abcd:ffff:ffff:ffff:ffff:ffff");
    expect(s.slash64).toBe(65536n);
    expect(s.kind).toBe("documentazione");
    const sp = split6(s.network, 48, 52, 3);
    expect(sp.total).toBe(16n);
    expect(sp.subnets.map(compressIPv6)).toEqual(["2001:db8:abcd::", "2001:db8:abcd:1000::", "2001:db8:abcd:2000::"]);
    expect(reversePtr6(parseIPv6("2001:db8::1")!)).toBe("1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.ip6.arpa");
    expect(eui64("00:1A:2B:3C:4D:5E")).toBe("21a:2bff:fe3c:4d5e");
  });
});

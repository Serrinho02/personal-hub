import { describe, expect, it } from "vitest";
import { blankDevice, parseIfaceList, ifaceListText } from "./devices";
import { blankSubnet, duplicateIps, firstFree, ipamReport } from "./ipam";
import { ipv4 } from "./subnet";

describe("IPAM", () => {
  const fw = blankDevice({ name: "FW-A", mgmtIp: "10.0.0.1/24", interfaces: parseIfaceList("port1=10.255.0.1/30@100>FW-B; port2=10.255.0.5/30@101>R-1") });
  const fwb = blankDevice({ name: "FW-B", mgmtIp: "10.0.0.2/24", interfaces: parseIfaceList("port1=10.255.0.2/30@100>FW-A") });
  const sw = blankDevice({ name: "SW", mgmtIp: "10.0.0.2/24" });
  const lan = blankSubnet({ cidr: "10.0.0.0/24", name: "Management", gateway: "10.0.0.254", dhcp: "10.0.0.100-10.0.0.199", reserved: "10.0.0.250 stampante" });

  it("interfacce dal testo e ritorno", () => {
    expect(fw.interfaces).toHaveLength(2);
    expect(fw.interfaces[0]).toMatchObject({ name: "port1", ip: "10.255.0.1/30", vlan: "100", peer: "FW-B", role: "p2p" });
    expect(ifaceListText(fw.interfaces)).toBe("port1=10.255.0.1/30@100>FW-B; port2=10.255.0.5/30@101>R-1");
  });

  it("sottorete definita: usati, conflitti, gateway, riservati, DHCP e primo libero", () => {
    const [r] = ipamReport([lan], [fw, fwb, sw]).filter((x) => !x.discovered);
    expect(r.cidr).toBe("10.0.0.0/24");
    expect(r.conflicts.map(ipv4)).toEqual(["10.0.0.2"]);
    expect(r.used).toBe(4); // .1 .2 .250 .254 (il .2 duplicato conta una volta)
    expect(ipv4(firstFree(r)!)).toBe("10.0.0.3");
    expect(r.freeRanges.some((x) => ipv4(x.from) === "10.0.0.200")).toBe(true);
    expect(r.free).toBe(254 - 4 - 100);
  });

  it("sottoreti punto-punto scoperte dalle interfacce", () => {
    const rep = ipamReport([lan], [fw, fwb]);
    const p2p = rep.filter((x) => x.discovered).map((x) => x.cidr);
    expect(p2p).toEqual(["10.255.0.0/30", "10.255.0.4/30"]);
    expect(rep.find((x) => x.cidr === "10.255.0.0/30")!.used).toBe(2);
  });

  it("IP duplicati tra dispositivi", () => {
    expect([...duplicateIps([fw, fwb, sw]).keys()].map(ipv4)).toEqual(["10.0.0.2"]);
  });
});

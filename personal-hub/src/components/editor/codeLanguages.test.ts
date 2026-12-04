import { describe, expect, it } from "vitest";
import { guessLanguage, lowlight } from "./codeLanguages";

const FORTI = `config system interface
    edit "port1"
        set ip 192.168.1.99 255.255.255.0
        set allowaccess ping https ssh
        set status enable
    next
end`;
const CISCO = `hostname SW-CORE-01
!
interface GigabitEthernet1/0/1
 description Uplink verso FW
 switchport mode trunk
 switchport trunk allowed vlan 10,20
!
ip route 0.0.0.0 0.0.0.0 10.0.0.1`;

const classes = (tree: unknown): string[] => {
  const out: string[] = [];
  const walk = (n: { properties?: { className?: string[] }; children?: unknown[] }) => {
    if (n.properties?.className) out.push(...n.properties.className);
    n.children?.forEach((c) => walk(c as never));
  };
  walk(tree as never);
  return out;
};

describe("linguaggi di configurazione", () => {
  it("riconosce FortiOS, Cisco, Junos, JSON", () => {
    expect(guessLanguage(FORTI)).toBe("fortios");
    expect(guessLanguage(CISCO)).toBe("cisco");
    expect(guessLanguage("set interfaces ge-0/0/0 unit 0 family inet address 10.0.0.1/24")).toBe("junos");
    expect(guessLanguage('{"a": 1}')).toBe("json");
    expect(guessLanguage("ciao a tutti")).toBeNull();
  });
  it("evidenzia FortiOS", () => {
    const c = classes(lowlight.highlight("fortios", FORTI));
    expect(c).toContain("hljs-section");
    expect(c).toContain("hljs-attr");
    expect(c).toContain("hljs-number");
    expect(c).toContain("hljs-literal");
  });
  it("evidenzia Cisco e Aruba (alias)", () => {
    const c = classes(lowlight.highlight("cisco", CISCO));
    expect(c).toContain("hljs-comment");
    expect(c).toContain("hljs-section");
    expect(c).toContain("hljs-string");
    expect(c).toContain("hljs-number");
    expect(lowlight.registered("aruba")).toBe(true);
    expect(lowlight.registered("fortigate")).toBe(true);
  });
});

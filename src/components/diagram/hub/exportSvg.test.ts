import { describe, expect, it } from "vitest";
import { sceneToSvg } from "./exportSvg";
import { FLOW_HUB, NETWORK_HUB } from "./templates";

describe("esportazione SVG dell'editor su misura", () => {
  it("genera un SVG vettoriale con etichette, zone e icone", () => {
    const { svg, width, height } = sceneToSvg(NETWORK_HUB.nodes, NETWORK_HUB.edges, "Rete");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).not.toContain("foreignObject");
    for (const t of ["FortiGate HA", "DMZ", "VLAN 10", "10.0.0.1", "MANAGEMENT (OOB)"]) expect(svg).toContain(t);
    expect(svg).toContain('stroke-dasharray="6 5"');
    expect(width).toBeGreaterThan(600);
    expect(height).toBeGreaterThan(400);
  });
  it("disegna frecce per i diagrammi di flusso", () => {
    const { svg } = sceneToSvg(FLOW_HUB.nodes, FLOW_HUB.edges);
    expect(svg).toContain("<marker");
    expect(svg).toContain("Approvata?");
    expect(svg).toContain("<polygon");
  });
  it("rifiuta un diagramma vuoto", () => {
    expect(() => sceneToSvg([], [])).toThrow();
  });
});

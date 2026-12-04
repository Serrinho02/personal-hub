import { MarkerType } from "@xyflow/react";
import type { HubEdge, HubEdgeData, HubNode } from "./nodes";

export interface HubScene {
  type: "personalhub-diagram";
  version: 1;
  nodes: HubNode[];
  edges: HubEdge[];
}

export const DEFAULT_EDGE: HubEdgeData = { path: "smooth", arrow: "none", color: "#64748b" };

/** Applica frecce e stile all'oggetto arco in base ai suoi dati. */
export function styledEdge(e: HubEdge): HubEdge {
  const d = { ...DEFAULT_EDGE, ...(e.data ?? {}) };
  const marker = { type: MarkerType.ArrowClosed, color: d.color ?? "#64748b", width: 16, height: 16 };
  return { ...e, type: "hub", data: d, markerEnd: d.arrow !== "none" ? marker : undefined, markerStart: d.arrow === "both" ? marker : undefined, zIndex: 5 };
}

const dev = (id: string, kind: string, label: string, x: number, y: number, sub?: string): HubNode => ({ id, type: "device", position: { x, y }, data: { kind, label, sub } as never });
const zone = (id: string, label: string, color: string, x: number, y: number, w: number, h: number): HubNode => ({ id, type: "zone", position: { x, y }, width: w, height: h, zIndex: -1, data: { label, color } });
const shape = (id: string, s: string, label: string, x: number, y: number, w: number, h: number, color?: string): HubNode => ({ id, type: "shape", position: { x, y }, width: w, height: h, data: { shape: s, label, color } as never });
const edge = (id: string, source: string, sh: string, target: string, th: string, data: Partial<HubEdgeData> = {}): HubEdge =>
  styledEdge({ id, source, sourceHandle: sh, target, targetHandle: th, type: "hub", data: { ...DEFAULT_EDGE, ...data } });

export const EMPTY_HUB: HubScene = { type: "personalhub-diagram", version: 1, nodes: [], edges: [] };

export const NETWORK_HUB: HubScene = {
  type: "personalhub-diagram",
  version: 1,
  nodes: [
    zone("z-mgmt", "Management (OOB)", "#10b981", 150, -170, 300, 150),
    zone("z-dmz", "DMZ", "#f97316", 440, 40, 280, 190),
    zone("z-lan", "LAN interna", "#3b82f6", 150, 290, 420, 340),
    dev("mgmt", "switch", "Switch management", 230, -140, "10.99.0.2"),
    dev("inet", "internet", "Internet", 20, 100),
    dev("fw", "firewall", "FortiGate HA", 230, 100, "10.0.0.1"),
    dev("web", "server", "Web server", 540, 90, "172.16.10.10"),
    dev("core", "l3switch", "Core switch", 230, 340, "VLAN 20, 30"),
    dev("ad", "server", "AD / DNS", 420, 340, "10.20.0.5"),
    dev("pc", "pc", "Client", 230, 510),
  ],
  edges: [
    edge("e1", "inet", "r", "fw", "l", { label: "WAN" }),
    edge("e2", "fw", "r", "web", "l", { label: "VLAN 10" }),
    edge("e3", "fw", "b", "core", "t", { label: "VLAN 20" }),
    edge("e4", "core", "r", "ad", "l"),
    edge("e5", "core", "b", "pc", "t"),
    edge("e6", "fw", "t", "mgmt", "b", { label: "MGMT", dashed: true, color: "#10b981" }),
  ],
};

export const FLOW_HUB: HubScene = {
  type: "personalhub-diagram",
  version: 1,
  nodes: [
    shape("s", "pill", "Richiesta ricevuta", 300, 20, 170, 48, "#10b981"),
    shape("a", "rounded", "Analisi della richiesta", 295, 110, 180, 60),
    shape("d", "diamond", "Approvata?", 315, 215, 140, 96, "#f59e0b"),
    shape("i", "rounded", "Implementazione", 295, 360, 180, 60),
    shape("r", "rounded", "Notifica del rifiuto", 560, 233, 180, 60, "#ef4444"),
    shape("f", "pill", "Chiusura", 300, 470, 170, 48, "#64748b"),
  ],
  edges: [
    edge("1", "s", "b", "a", "t", { arrow: "end" }),
    edge("2", "a", "b", "d", "t", { arrow: "end" }),
    edge("3", "d", "b", "i", "t", { arrow: "end", label: "Sì" }),
    edge("4", "d", "r", "r", "l", { arrow: "end", label: "No" }),
    edge("5", "i", "b", "f", "t", { arrow: "end" }),
    edge("6", "r", "b", "f", "r", { arrow: "end" }),
  ],
};

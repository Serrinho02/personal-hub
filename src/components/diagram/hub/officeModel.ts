/**
 * Modello neutro del diagramma per PowerPoint e Visio: forme, testi, icone e linee con coordinate in pixel.
 * Stessa geometria dell'SVG esportato, così il risultato ha lo stesso aspetto ma ogni pezzo resta modificabile.
 */
import { getBezierPath, getSmoothStepPath, getStraightPath, Position } from "@xyflow/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { deviceColor, deviceIcon, type HubEdge, type HubNode } from "./nodes";

export type Geom = "rect" | "roundRect" | "ellipse" | "diamond" | "parallelogram" | "document" | "cylinder" | "pill";

export interface OShape {
  t: "shape";
  id: string;
  /** nodo del diagramma a cui appartiene (per agganciare i connettori) */
  nodeId?: string;
  name: string;
  geom: Geom;
  x: number;
  y: number;
  w: number;
  h: number;
  /** raggio degli angoli in px (roundRect) */
  radius?: number;
  fill?: string;
  line?: string;
  lineWidth?: number;
  dash?: boolean;
  text?: string;
  textColor?: string;
  fontSize?: number;
  bold?: boolean;
  mono?: boolean;
  align?: "left" | "center";
  valign?: "top" | "middle";
  letterSpacing?: number;
}
export interface OIcon {
  t: "icon";
  id: string;
  nodeId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** SVG completo (lucide) o immagine importata come data URL */
  svg?: string;
  image?: string;
}
export interface OPoint {
  x: number;
  y: number;
  /** curva quadratica che termina in questo punto (controllo cx, cy) */
  q?: { x: number; y: number };
  /** curva cubica che termina in questo punto */
  c?: { x1: number; y1: number; x2: number; y2: number };
}
export interface OLine {
  t: "line";
  id: string;
  points: OPoint[];
  color: string;
  width: number;
  dash: boolean;
  arrowStart: boolean;
  arrowEnd: boolean;
  from?: string;
  to?: string;
  straight: boolean;
}
export type OItem = OShape | OIcon | OLine;

export interface OScene {
  items: OItem[];
  /** riquadro del disegno (px) */
  minX: number;
  minY: number;
  width: number;
  height: number;
  title?: string;
}

export const TEXT = "#18181b";
export const MUTED = "#6b6b76";

/** Mescola un colore esadecimale con il bianco (pct = percentuale del colore). */
export function tint(hex: string, pct: number): string {
  const h = (hex.startsWith("#") ? hex : "#64748b").replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const m = (c: number) => Math.round(c * (pct / 100) + 255 * (1 - pct / 100));
  return `#${[m((n >> 16) & 255), m((n >> 8) & 255), m(n & 255)].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}
const solid = (c: string | undefined, fallback: string) => (c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : fallback);

const size = (n: HubNode) => ({
  w: n.measured?.width ?? n.width ?? (n.type === "device" ? 124 : 140),
  h: n.measured?.height ?? n.height ?? (n.type === "device" ? 90 : 60),
});

function handlePoint(n: HubNode, side: string | null | undefined): { x: number; y: number; pos: Position } {
  const { w, h } = size(n);
  let box = { x: n.position.x, y: n.position.y, w, h };
  if (n.type === "device") {
    if (side === "b" || !side) return { x: n.position.x + w / 2, y: n.position.y + h, pos: Position.Bottom };
    box = { x: n.position.x + (w - 58) / 2, y: n.position.y, w: 58, h: 58 };
  }
  switch (side) {
    case "t":
      return { x: box.x + box.w / 2, y: box.y, pos: Position.Top };
    case "r":
      return { x: box.x + box.w, y: box.y + box.h / 2, pos: Position.Right };
    case "l":
      return { x: box.x, y: box.y + box.h / 2, pos: Position.Left };
    default:
      return { x: box.x + box.w / 2, y: box.y + box.h, pos: Position.Bottom };
  }
}

/** Percorso SVG (M, L, Q, C) → punti. */
export function pathToPoints(d: string): OPoint[] {
  const out: OPoint[] = [];
  const re = /([MLQC])\s*([^MLQC]*)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    const n = (m[2].match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
    const cmd = m[1].toUpperCase();
    if (cmd === "M" || cmd === "L") for (let i = 0; i + 1 < n.length; i += 2) out.push({ x: n[i], y: n[i + 1] });
    else if (cmd === "Q") for (let i = 0; i + 3 < n.length; i += 4) out.push({ x: n[i + 2], y: n[i + 3], q: { x: n[i], y: n[i + 1] } });
    else if (cmd === "C") for (let i = 0; i + 5 < n.length; i += 6) out.push({ x: n[i + 4], y: n[i + 5], c: { x1: n[i], y1: n[i + 1], x2: n[i + 2], y2: n[i + 3] } });
  }
  // punti doppi consecutivi (es. M x,y L x,y)
  return out.filter((p, i) => i === 0 || p.q || p.c || p.x !== out[i - 1].x || p.y !== out[i - 1].y);
}

const iconMarkup = (n: HubNode & { type: "device" }, color: string) =>
  (() => {
    const m = renderToStaticMarkup(createElement(deviceIcon(n.data), { size: 27, strokeWidth: 1.7, color }));
    return m.includes("xmlns=") ? m : m.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  })();

export function buildOfficeScene(nodes: HubNode[], edges: HubEdge[], title?: string): OScene {
  if (!nodes.length) throw new Error("Il diagramma è vuoto");
  const items: OItem[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    const { w, h } = size(n);
    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y - (n.type === "zone" ? 12 : 0));
    maxX = Math.max(maxX, n.position.x + w);
    maxY = Math.max(maxY, n.position.y + h);
  }
  const pad = 32;
  minX -= pad;
  minY -= pad;
  const byId = new Map(nodes.map((n) => [n.id, n]));

  // zone sotto a tutto
  for (const n of nodes.filter((x) => x.type === "zone")) {
    if (n.type !== "zone") continue;
    const { w, h } = size(n);
    const c = solid(n.data.color, "#6366f1");
    items.push({ t: "shape", id: `${n.id}`, nodeId: n.id, name: `Zona ${n.data.label}`, geom: "roundRect", x: n.position.x, y: n.position.y, w, h, radius: 16, fill: tint(c, 6), line: tint(c, 55), lineWidth: 1.5, dash: true });
    const title = n.data.label.toUpperCase();
    const tw = title.length * 7.8 + 26;
    items.push({ t: "shape", id: `${n.id}-t`, name: `Titolo ${n.data.label}`, geom: "pill", x: n.position.x + 12, y: n.position.y - 11, w: tw, h: 22, fill: c, text: title, textColor: "#ffffff", fontSize: 8.5, bold: true, letterSpacing: 0.6 });
  }

  // collegamenti
  for (const e of edges) {
    const s = byId.get(e.source);
    const t = byId.get(e.target);
    if (!s || !t) continue;
    const d = { path: "smooth", arrow: "none", ...(e.data ?? {}) } as NonNullable<HubEdge["data"]>;
    const a = handlePoint(s, e.sourceHandle);
    const b = handlePoint(t, e.targetHandle);
    const args = { sourceX: a.x, sourceY: a.y, sourcePosition: a.pos, targetX: b.x, targetY: b.y, targetPosition: b.pos };
    const [path, lx, ly] = d.path === "straight" ? getStraightPath(args) : d.path === "bezier" ? getBezierPath(args) : getSmoothStepPath({ ...args, borderRadius: d.path === "step" ? 0 : 14, offset: 22 });
    const color = solid(d.color, "#64748b");
    items.push({ t: "line", id: e.id, points: pathToPoints(path), color, width: d.width ?? 1.75, dash: !!(d.dashed || d.animated), arrowStart: d.arrow === "both", arrowEnd: d.arrow !== "none", from: e.source, to: e.target, straight: d.path === "straight" });
    if (d.label) {
      const w = d.label.length * 6.4 + 18;
      items.push({ t: "shape", id: `${e.id}-l`, name: `Etichetta ${d.label}`, geom: "pill", x: lx - w / 2, y: ly - 10, w, h: 20, fill: "#ffffff", line: tint(color, 40), lineWidth: 1, text: d.label, textColor: TEXT, fontSize: 8.5 });
    }
  }

  for (const n of nodes) {
    const { w, h } = size(n);
    const { x, y } = n.position;
    if (n.type === "zone") continue;
    if (n.type === "note") {
      items.push({ t: "shape", id: n.id, nodeId: n.id, name: "Nota", geom: "roundRect", x, y, w, h, radius: 8, fill: "#fef3c7", line: "#fcd34d", lineWidth: 1, text: n.data.label, textColor: "#451a03", fontSize: 9.5, align: "left", valign: "top" });
      continue;
    }
    if (n.type === "device") {
      const c = solid(deviceColor(n.data), "#64748b");
      const tx = x + (w - 58) / 2;
      items.push({ t: "shape", id: n.id, nodeId: n.id, name: n.data.label, geom: "roundRect", x: tx, y, w: 58, h: 58, radius: 16, fill: n.data.image ? "#ffffff" : tint(c, 12), line: tint(c, 38), lineWidth: 1 });
      items.push({ t: "icon", id: `${n.id}-i`, nodeId: n.id, x: tx + 15.5, y: y + 15.5, w: 27, h: 27, ...(n.data.image ? { image: n.data.image } : { svg: iconMarkup(n as HubNode & { type: "device" }, c) }) });
      const lines = n.data.label.split("\n").length + Math.floor(n.data.label.length / 19);
      items.push({ t: "shape", id: `${n.id}-n`, name: `Nome ${n.data.label}`, geom: "rect", x: x - 8, y: y + 62, w: w + 16, h: 16 * Math.max(1, lines), text: n.data.label, textColor: TEXT, fontSize: 9, bold: true });
      if (n.data.sub) {
        const sl = n.data.sub.split("\n").length;
        items.push({ t: "shape", id: `${n.id}-s`, name: `Dettagli ${n.data.label}`, geom: "rect", x: x - 8, y: y + 62 + 16 * Math.max(1, lines), w: w + 16, h: 13 * sl + 2, text: n.data.sub, textColor: MUTED, fontSize: 7.5, mono: true });
      }
      continue;
    }
    // forme
    const c = solid(n.data.color, "#6366f1");
    const isText = n.data.shape === "text";
    const geom: Geom = n.data.shape === "rounded" ? "roundRect" : n.data.shape === "pill" ? "pill" : n.data.shape === "text" ? "rect" : (n.data.shape as Geom);
    items.push({ t: "shape", id: n.id, nodeId: n.id, name: n.data.label || "Forma", geom, x, y, w, h, radius: n.data.shape === "rounded" ? 12 : n.data.shape === "rect" ? 3 : undefined, fill: isText ? undefined : tint(c, 12), line: isText ? undefined : tint(c, 70), lineWidth: 1.5, text: n.data.label, textColor: TEXT, fontSize: isText ? 10.5 : 9.5, bold: false });
  }
  return { items, minX, minY, width: maxX - minX + pad, height: maxY - minY + pad, title };
}

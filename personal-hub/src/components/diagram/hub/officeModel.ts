/**
 * Modello neutro del diagramma per PowerPoint e Visio: forme, testi, icone e linee con coordinate in pixel.
 * Stessa geometria dell'SVG esportato, così il risultato ha lo stesso aspetto ma ogni pezzo resta modificabile.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { absolutize, alongPath, edgeRoute, nodeSize, pathToPoints as toPoints } from "./geometry";
import { deviceColor, deviceIcon, type DeviceData, type HubEdge, type HubNode } from "./nodes";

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
  /** rientro del testo a sinistra (px) */
  indent?: number;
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

const size = nodeSize;

/** Percorso SVG → punti (riesportato per compatibilità). */
export const pathToPoints = toPoints;

const iconMarkup = (n: { data: DeviceData }, color: string, px = 27) =>
  (() => {
    const m = renderToStaticMarkup(createElement(deviceIcon(n.data), { size: px, strokeWidth: 1.7, color }));
    return m.includes("xmlns=") ? m : m.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  })();

export function buildOfficeScene(rawNodes: HubNode[], edges: HubEdge[], title?: string): OScene {
  if (!rawNodes.length) throw new Error("Il diagramma è vuoto");
  const nodes = absolutize(rawNodes);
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
  for (const e of edges)
    for (const p of e.data?.points ?? []) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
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

  // firewall con VDOM: telaio e contesti, sotto ai collegamenti
  for (const n of nodes) {
    if (n.type !== "chassis") continue;
    const { w, h } = size(n);
    const { x, y } = n.position;
    const c = solid(deviceColor(n.data), "#ef4444");
    items.push({ t: "shape", id: n.id, nodeId: n.id, name: n.data.label, geom: "roundRect", x, y, w, h, radius: 18, fill: tint(c, 6), line: tint(c, 45), lineWidth: 1.5 });
    items.push({ t: "shape", id: `${n.id}-h`, name: `Intestazione ${n.data.label}`, geom: "rect", x: x + 1, y: y + 45, w: w - 2, h: 1, fill: tint(c, 28) });
    items.push({ t: "shape", id: `${n.id}-tile`, name: "Icona", geom: "roundRect", x: x + 12, y: y + 7, w: 32, h: 32, radius: 10, fill: tint(c, 16), line: tint(c, 38), lineWidth: 1 });
    items.push({ t: "icon", id: `${n.id}-i`, nodeId: n.id, x: x + 19.5, y: y + 14.5, w: 17, h: 17, ...(n.data.image ? { image: n.data.image } : { svg: iconMarkup(n, c, 17) }) });
    items.push({ t: "shape", id: `${n.id}-n`, name: `Nome ${n.data.label}`, geom: "rect", x: x + 52, y: y + 7, w: Math.max(60, w - 150), h: n.data.sub ? 18 : 32, text: n.data.label, textColor: TEXT, fontSize: 9.5, bold: true, align: "left" });
    if (n.data.sub) items.push({ t: "shape", id: `${n.id}-s`, name: `Dettagli ${n.data.label}`, geom: "rect", x: x + 52, y: y + 24, w: Math.max(60, w - 150), h: 16, text: n.data.sub.replace(/\n/g, " · "), textColor: MUTED, fontSize: 7.5, mono: true, align: "left" });
    const tag = (n.data.vdomLabel ?? "VDOM").toUpperCase();
    const tw = tag.length * 6.6 + 18;
    items.push({ t: "shape", id: `${n.id}-tag`, name: "Etichetta VDOM", geom: "pill", x: x + w - 12 - tw, y: y + 14, w: tw, h: 18, fill: tint(c, 18), text: tag, textColor: c, fontSize: 7.5, bold: true });
  }
  for (const n of nodes) {
    if (n.type !== "vdom") continue;
    const { w, h } = size(n);
    const { x, y } = n.position;
    const c = solid(n.data.color, "#6366f1");
    items.push({ t: "shape", id: n.id, nodeId: n.id, name: `VDOM ${n.data.label}`, geom: "roundRect", x, y, w, h, radius: 12, fill: "#ffffff", line: tint(c, 55), lineWidth: 1.5 });
    items.push({ t: "shape", id: `${n.id}-h`, name: `Nome VDOM ${n.data.label}`, geom: "roundRect", x: x + 1.5, y: y + 1.5, w: w - 3, h: 26, radius: 10, fill: tint(c, 14), text: n.data.label, textColor: TEXT, fontSize: 9, bold: true, align: "left", indent: 14 });
    items.push({ t: "shape", id: `${n.id}-dot`, name: "Colore VDOM", geom: "ellipse", x: x + 10, y: y + 10.5, w: 8, h: 8, fill: c });
    if (n.data.sub) items.push({ t: "shape", id: `${n.id}-s`, name: `Dettagli VDOM ${n.data.label}`, geom: "rect", x: x + 4, y: y + 32, w: w - 8, h: Math.max(16, h - 38), text: n.data.sub, textColor: MUTED, fontSize: 7.5, mono: true, align: "left", valign: "top" });
  }

  // collegamenti
  for (const e of edges) {
    const s = byId.get(e.source);
    const t = byId.get(e.target);
    if (!s || !t) continue;
    const d = { path: "smooth", arrow: "none", ...(e.data ?? {}) } as NonNullable<HubEdge["data"]>;
    const r = edgeRoute(e, s, t);
    const color = solid(d.color, "#64748b");
    items.push({ t: "line", id: e.id, points: r.points.length ? r.points : [r.start, r.end], color, width: d.width ?? 1.75, dash: !!(d.dashed || d.animated), arrowStart: d.arrow === "both", arrowEnd: d.arrow !== "none", from: s.type === "point" ? undefined : e.source, to: t.type === "point" ? undefined : e.target, straight: d.path === "straight" && !(d.points ?? []).length });
    if (d.label) {
      const w = d.label.length * 6.4 + 18;
      items.push({ t: "shape", id: `${e.id}-l`, name: `Etichetta ${d.label}`, geom: "pill", x: r.label.x - w / 2, y: r.label.y - 10, w, h: 20, fill: "#ffffff", line: tint(color, 40), lineWidth: 1, text: d.label, textColor: TEXT, fontSize: 8.5 });
    }
    for (const [text, fromEnd] of [
      [d.sourceLabel, false],
      [d.targetLabel, true],
    ] as const) {
      if (!text) continue;
      const p = alongPath(r.points.length ? r.points : [r.start, r.end], 26, fromEnd);
      const w = text.length * 5.9 + 12;
      items.push({ t: "shape", id: `${e.id}-${fromEnd ? "t" : "s"}`, name: `Porta ${text}`, geom: "roundRect", x: p.x - w / 2, y: p.y - 8, w, h: 16, radius: 4, fill: "#ffffff", line: tint(color, 30), lineWidth: 0.75, text, textColor: MUTED, fontSize: 7, mono: true });
    }
  }

  for (const n of nodes) {
    const { w, h } = size(n);
    const { x, y } = n.position;
    if (n.type === "zone" || n.type === "chassis" || n.type === "vdom" || n.type === "point") continue;
    if (n.type === "note") {
      items.push({ t: "shape", id: n.id, nodeId: n.id, name: "Nota", geom: "roundRect", x, y, w, h, radius: 8, fill: "#fef3c7", line: "#fcd34d", lineWidth: 1, text: n.data.label, textColor: "#451a03", fontSize: 9.5, align: "left", valign: "top" });
      continue;
    }
    if (n.type === "device") {
      const c = solid(deviceColor(n.data), "#64748b");
      const tx = x + (w - 58) / 2;
      items.push({ t: "shape", id: n.id, nodeId: n.id, name: n.data.label, geom: "roundRect", x: tx, y, w: 58, h: 58, radius: 16, fill: n.data.image ? "#ffffff" : tint(c, 12), line: tint(c, 38), lineWidth: 1 });
      items.push({ t: "icon", id: `${n.id}-i`, nodeId: n.id, x: tx + 15.5, y: y + 15.5, w: 27, h: 27, ...(n.data.image ? { image: n.data.image } : { svg: iconMarkup(n, c) }) });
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

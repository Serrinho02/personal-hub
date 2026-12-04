/**
 * Geometria condivisa da editor ed esportazioni: posizioni assolute (anche dei VDOM dentro i firewall),
 * punti di aggancio, collegamenti liberi sul bordo e percorsi con punti intermedi.
 */
import { getBezierPath, getSmoothStepPath, getStraightPath, Position } from "@xyflow/react";
import type { HubEdge, HubEdgeData, HubNode } from "./nodes";

export interface Pt {
  x: number;
  y: number;
}
/** Punto di un percorso: con «q» è la fine di una curva quadratica, con «c» di una cubica. */
export interface PathPt extends Pt {
  q?: Pt;
  c?: { x1: number; y1: number; x2: number; y2: number };
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const DEVICE_W = 124;
export const TILE = 58;

export function nodeSize(n: HubNode): { w: number; h: number } {
  if (n.type === "point") return { w: 12, h: 12 };
  return {
    w: n.measured?.width ?? n.width ?? (n.type === "device" ? DEVICE_W : n.type === "vdom" ? 200 : n.type === "chassis" ? 520 : 140),
    h: n.measured?.height ?? n.height ?? (n.type === "device" ? 90 : n.type === "vdom" ? 140 : n.type === "chassis" ? 260 : 60),
  };
}

/** Nodi con posizione assoluta (i figli dei firewall hanno coordinate relative al padre). */
export function absolutize(nodes: HubNode[]): HubNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const cache = new Map<string, Pt>();
  const abs = (n: HubNode, depth = 0): Pt => {
    const hit = cache.get(n.id);
    if (hit) return hit;
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
    const p = parent && depth < 8 ? abs(parent, depth + 1) : { x: 0, y: 0 };
    const r = { x: p.x + n.position.x, y: p.y + n.position.y };
    cache.set(n.id, r);
    return r;
  };
  return nodes.map((n) => ({ ...n, position: abs(n), parentId: undefined }) as HubNode);
}

/** Riquadro usato per agganciare i collegamenti liberi (per i dispositivi: la piastrella dell'icona). */
export function anchorBox(n: HubNode): Box {
  const { w, h } = nodeSize(n);
  if (n.type === "point") return { x: n.position.x + 6, y: n.position.y + 6, w: 0, h: 0 };
  if (n.type === "device") return { x: n.position.x + (w - TILE) / 2, y: n.position.y, w: TILE, h: TILE };
  return { x: n.position.x, y: n.position.y, w, h };
}
export const boxCenter = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** Punto del bordo del riquadro nella direzione di «toward» (con un piccolo stacco). */
export function borderPoint(b: Box, toward: Pt, gap = 3): Pt {
  const c = boxCenter(b);
  if (b.w === 0 && b.h === 0) return c;
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return { x: c.x, y: b.y };
  const hw = b.w / 2 + gap;
  const hh = b.h / 2 + gap;
  const t = Math.min(dx !== 0 ? hw / Math.abs(dx) : Infinity, dy !== 0 ? hh / Math.abs(dy) : Infinity);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

/** Lato del riquadro più vicino al punto (per orientare le curve). */
function sideOf(b: Box, p: Pt): Position {
  const c = boxCenter(b);
  const dx = (p.x - c.x) / Math.max(b.w, 1);
  const dy = (p.y - c.y) / Math.max(b.h, 1);
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? Position.Right : Position.Left) : dy > 0 ? Position.Bottom : Position.Top;
}

/** Coordinate di un punto di connessione fisso (stessa geometria dei nodi a schermo). */
export function handlePoint(n: HubNode, side: string | null | undefined): Pt & { pos: Position } {
  const { w, h } = nodeSize(n);
  if (n.type === "point") return { x: n.position.x + 6, y: n.position.y + 6, pos: Position.Right };
  let box = { x: n.position.x, y: n.position.y, w, h };
  if (n.type === "device") {
    if (side === "b" || !side) return { x: n.position.x + w / 2, y: n.position.y + h, pos: Position.Bottom };
    box = { x: n.position.x + (w - TILE) / 2, y: n.position.y, w: TILE, h: TILE };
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
export function pathToPoints(d: string): PathPt[] {
  const out: PathPt[] = [];
  const re = /([MLQC])\s*([^MLQC]*)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    const n = (m[2].match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
    const cmd = m[1].toUpperCase();
    if (cmd === "M" || cmd === "L") for (let i = 0; i + 1 < n.length; i += 2) out.push({ x: n[i], y: n[i + 1] });
    else if (cmd === "Q") for (let i = 0; i + 3 < n.length; i += 4) out.push({ x: n[i + 2], y: n[i + 3], q: { x: n[i], y: n[i + 1] } });
    else if (cmd === "C") for (let i = 0; i + 5 < n.length; i += 6) out.push({ x: n[i + 4], y: n[i + 5], c: { x1: n[i], y1: n[i + 1], x2: n[i + 2], y2: n[i + 3] } });
  }
  return out.filter((p, i) => i === 0 || p.q || p.c || p.x !== out[i - 1].x || p.y !== out[i - 1].y);
}

export function pointsToPath(pts: PathPt[]): string {
  return pts
    .map((p, i) => {
      const f = (v: number) => Math.round(v * 100) / 100;
      if (i === 0) return `M${f(p.x)},${f(p.y)}`;
      if (p.q) return `Q${f(p.q.x)},${f(p.q.y)} ${f(p.x)},${f(p.y)}`;
      if (p.c) return `C${f(p.c.x1)},${f(p.c.y1)} ${f(p.c.x2)},${f(p.c.y2)} ${f(p.x)},${f(p.y)}`;
      return `L${f(p.x)},${f(p.y)}`;
    })
    .join(" ");
}

/** Spezzata con angoli arrotondati (r = raggio). */
function rounded(pts: Pt[], r: number): PathPt[] {
  if (pts.length < 3 || r <= 0) return pts.map((p) => ({ ...p }));
  const out: PathPt[] = [{ ...pts[0] }];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const d1 = Math.hypot(b.x - a.x, b.y - a.y);
    const d2 = Math.hypot(c.x - b.x, c.y - b.y);
    const k = Math.min(r, d1 / 2, d2 / 2);
    if (k < 0.5) {
      out.push({ ...b });
      continue;
    }
    out.push({ x: b.x + ((a.x - b.x) / d1) * k, y: b.y + ((a.y - b.y) / d1) * k });
    out.push({ x: b.x + ((c.x - b.x) / d2) * k, y: b.y + ((c.y - b.y) / d2) * k, q: { x: b.x, y: b.y } });
  }
  out.push({ ...pts[pts.length - 1] });
  return out;
}

/** Percorso a gomito che passa per i punti: tratti solo orizzontali e verticali. */
function orthogonal(pts: Pt[], startSide?: Position): Pt[] {
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = out[out.length - 1];
    const b = pts[i];
    if (a.x !== b.x && a.y !== b.y) {
      const horizontalFirst = i === 1 && startSide ? startSide === Position.Left || startSide === Position.Right : Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
      out.push(horizontalFirst ? { x: b.x, y: a.y } : { x: a.x, y: b.y });
    }
    out.push(b);
  }
  return out;
}

/** Spline di Catmull-Rom attraverso i punti (curve «libere» con punti intermedi). */
function spline(pts: Pt[]): PathPt[] {
  const out: PathPt[] = [{ ...pts[0] }];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    out.push({ x: p2.x, y: p2.y, c: { x1: p1.x + (p2.x - p0.x) / 6, y1: p1.y + (p2.y - p0.y) / 6, x2: p2.x - (p3.x - p1.x) / 6, y2: p2.y - (p3.y - p1.y) / 6 } });
  }
  return out;
}

/** Punto a metà lunghezza (approssimata) del percorso, e punti a distanza fissa dagli estremi. */
export function alongPath(pts: PathPt[], at: number | "mid", fromEnd = false): Pt {
  const flat: Pt[] = [];
  pts.forEach((p, i) => {
    if (i && p.c) {
      const a = pts[i - 1];
      for (let k = 1; k <= 8; k++) {
        const t = k / 8;
        const u = 1 - t;
        flat.push({ x: u * u * u * a.x + 3 * u * u * t * p.c.x1 + 3 * u * t * t * p.c.x2 + t * t * t * p.x, y: u * u * u * a.y + 3 * u * u * t * p.c.y1 + 3 * u * t * t * p.c.y2 + t * t * t * p.y });
      }
    } else flat.push({ x: p.x, y: p.y });
  });
  const seq = fromEnd ? [...flat].reverse() : flat;
  const lens = seq.slice(1).map((p, i) => Math.hypot(p.x - seq[i].x, p.y - seq[i].y));
  const total = lens.reduce((a, b) => a + b, 0);
  let target = at === "mid" ? total / 2 : Math.min(at, total / 2);
  for (let i = 0; i < lens.length; i++) {
    if (target <= lens[i]) {
      const t = lens[i] ? target / lens[i] : 0;
      return { x: seq[i].x + (seq[i + 1].x - seq[i].x) * t, y: seq[i].y + (seq[i + 1].y - seq[i].y) * t };
    }
    target -= lens[i];
  }
  return seq[seq.length - 1] ?? { x: 0, y: 0 };
}

export interface EdgeRoute {
  d: string;
  points: PathPt[];
  label: Pt;
  start: Pt;
  end: Pt;
  /** angoli effettivi (per maniglie e frecce) */
  corners: Pt[];
}

const DEFAULTS: HubEdgeData = { path: "smooth", arrow: "none" };

/** Percorso completo di un collegamento a partire dai nodi con posizioni assolute. */
export function edgeRoute(e: HubEdge, source: HubNode, target: HubNode): EdgeRoute {
  const d = { ...DEFAULTS, ...(e.data ?? {}) };
  const way = (d.points ?? []).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const sBox = anchorBox(source);
  const tBox = anchorBox(target);
  const floating = d.floating || source.type === "point" || target.type === "point";
  const start: Pt & { pos?: Position } = floating ? borderPoint(sBox, way[0] ?? boxCenter(tBox), source.type === "point" ? 0 : 3) : handlePoint(source, e.sourceHandle);
  const end: Pt & { pos?: Position } = floating ? borderPoint(tBox, way[way.length - 1] ?? boxCenter(sBox), target.type === "point" ? 0 : 3) : handlePoint(target, e.targetHandle);
  if (!way.length && !floating) {
    const a = start as Pt & { pos: Position };
    const b = end as Pt & { pos: Position };
    const args = { sourceX: a.x, sourceY: a.y, sourcePosition: a.pos, targetX: b.x, targetY: b.y, targetPosition: b.pos };
    const [path, lx, ly] = d.path === "straight" ? getStraightPath(args) : d.path === "bezier" ? getBezierPath(args) : getSmoothStepPath({ ...args, borderRadius: d.path === "step" ? 0 : 14, offset: 22 });
    const points = pathToPoints(path);
    return { d: path, points, label: { x: lx, y: ly }, start: a, end: b, corners: [] };
  }
  const startSide = floating ? sideOf(sBox, start) : (start as { pos?: Position }).pos;
  let corners: Pt[] = [start, ...way, end];
  let points: PathPt[];
  if (d.path === "straight") points = corners.map((p) => ({ ...p }));
  else if (d.path === "bezier") points = corners.length === 2 ? spline([start, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, end]) : spline(corners);
  else {
    // gomito (anche «curvo», che arrotonda gli angoli)
    corners = way.length || d.path === "step" || d.path === "smooth" ? orthogonal(corners, startSide) : corners;
    points = rounded(corners, d.path === "step" ? 0 : 14);
  }
  return { d: pointsToPath(points), points, label: alongPath(points, "mid"), start, end, corners: [start, ...way, end] };
}

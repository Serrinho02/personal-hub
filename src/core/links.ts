/** Collegamenti tra pagine ([[...]]): estrazione dai documenti, collegamenti in entrata e grafo. */
import type { Note } from "./types";

// ogni modifica crea un nuovo oggetto doc: la cache per oggetto è sempre coerente
const cache = new WeakMap<object, { id: string; links: string[]; devices: string[] }>();

/** Id delle pagine a cui `note` rimanda (senza duplicati, in ordine di apparizione). */
export function linksOf(note: Pick<Note, "id" | "doc">): string[] {
  const key = note.doc && typeof note.doc === "object" ? (note.doc as object) : null;
  if (!key) return [];
  return scan(note, key).links;
}

/** Id dei dispositivi dell'inventario citati nella pagina con [[...]]. */
export function deviceRefsOf(note: Pick<Note, "id" | "doc">): string[] {
  const key = note.doc && typeof note.doc === "object" ? (note.doc as object) : null;
  if (!key) return [];
  return scan(note, key).devices;
}

function scan(note: Pick<Note, "id" | "doc">, key: object) {
  const hit = cache.get(key);
  if (hit && hit.id === note.id) return hit;
  const links: string[] = [];
  const devices: string[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    const node = n as { type?: string; attrs?: { id?: unknown; ref?: unknown }; content?: unknown[] };
    if (node.type === "noteLink" && typeof node.attrs?.id === "string") {
      const id = node.attrs.id;
      if (node.attrs.ref === "device") !devices.includes(id) && devices.push(id);
      else if (id !== note.id && !links.includes(id)) links.push(id);
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  walk(note.doc);
  const out = { id: note.id, links, devices };
  cache.set(key, out);
  return out;
}

/** Pagine che rimandano a `id`. */
export function backlinksOf(id: string, notes: Note[]): Note[] {
  return notes.filter((n) => n.id !== id && linksOf(n).includes(id));
}

export interface GraphNode {
  id: string;
  title: string;
  degree: number;
  x: number;
  y: number;
}
export interface GraphEdge {
  a: string;
  b: string;
}

/**
 * Grafo delle pagine con disposizione a forze (calcolata una volta, senza librerie).
 * `includeLonely`: mostra anche le pagine senza collegamenti.
 */
export function buildGraph(notes: Note[], includeLonely: boolean, focus?: string): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const ids = new Set(notes.map((n) => n.id));
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  for (const n of notes)
    for (const t of linksOf(n)) {
      if (!ids.has(t)) continue;
      const k = n.id < t ? `${n.id}|${t}` : `${t}|${n.id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      edges.push({ a: n.id, b: t });
    }
  const degree = new Map<string, number>();
  for (const e of edges) {
    degree.set(e.a, (degree.get(e.a) ?? 0) + 1);
    degree.set(e.b, (degree.get(e.b) ?? 0) + 1);
  }
  const picked = notes.filter((n) => includeLonely || degree.has(n.id) || n.id === focus);
  const N = picked.length;
  // posizione iniziale deterministica su una spirale
  const nodes: GraphNode[] = picked.map((n, i) => {
    const r = 30 * Math.sqrt(i + 1);
    const a = i * 2.399963;
    return { id: n.id, title: n.title || "Senza titolo", degree: degree.get(n.id) ?? 0, x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const E = edges.filter((e) => idx.has(e.a) && idx.has(e.b));
  const iters = N > 400 ? 120 : 260;
  for (let it = 0; it < iters; it++) {
    const cool = 1 - it / iters;
    const fx = new Float64Array(N);
    const fy = new Float64Array(N);
    for (let i = 0; i < N; i++)
      for (let j = i + 1; j < N; j++) {
        let dx = nodes[i].x - nodes[j].x;
        let dy = nodes[i].y - nodes[j].y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) {
          dx = 0.1;
          dy = 0.1;
          d2 = 0.02;
        }
        const f = 2600 / d2;
        const d = Math.sqrt(d2);
        fx[i] += (dx / d) * f;
        fy[i] += (dy / d) * f;
        fx[j] -= (dx / d) * f;
        fy[j] -= (dy / d) * f;
      }
    for (const e of E) {
      const i = idx.get(e.a)!;
      const j = idx.get(e.b)!;
      const dx = nodes[j].x - nodes[i].x;
      const dy = nodes[j].y - nodes[i].y;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.1;
      const f = (d - 90) * 0.06;
      fx[i] += (dx / d) * f;
      fy[i] += (dy / d) * f;
      fx[j] -= (dx / d) * f;
      fy[j] -= (dy / d) * f;
    }
    for (let i = 0; i < N; i++) {
      // gravità verso il centro: tiene vicine anche le pagine isolate
      fx[i] -= nodes[i].x * 0.012;
      fy[i] -= nodes[i].y * 0.012;
      const m = Math.min(28 * cool + 1, Math.hypot(fx[i], fy[i]));
      const len = Math.hypot(fx[i], fy[i]) || 1;
      nodes[i].x += (fx[i] / len) * m;
      nodes[i].y += (fy[i] / len) * m;
    }
  }
  return { nodes, edges: E };
}

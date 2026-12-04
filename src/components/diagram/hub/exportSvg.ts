/**
 * Esportazione vettoriale dell'editor su misura: genera un SVG "puro" (niente HTML incorporato)
 * a partire dai dati del diagramma. Funziona allo stesso modo in WebView2 e WebKit e si apre
 * correttamente anche in PowerPoint, Visio e nei browser.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { absolutize, alongPath, edgeRoute, nodeSize } from "./geometry";
import { deviceColor, deviceIcon, type DeviceData, type HubEdge, type HubNode } from "./nodes";

const FONT = "Segoe UI, Inter, Helvetica, Arial, sans-serif";
const MONO = "Cascadia Code, Consolas, monospace";
const TEXT = "#18181b";
const MUTED = "#6b6b76";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Mescola un colore esadecimale con il bianco (pct = percentuale del colore). */
function tint(hex: string, pct: number): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const m = (c: number) => Math.round(c * (pct / 100) + 255 * (1 - pct / 100));
  return `#${[m(r), m(g), m(b)].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Spezza un testo in righe di larghezza massima approssimata. */
function wrap(text: string, maxChars: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      if (!word) continue;
      if ((line + " " + word).trim().length > maxChars && line) {
        out.push(line);
        line = word;
      } else line = (line + " " + word).trim();
    }
    out.push(line);
  }
  return out;
}

function textBlock(lines: string[], cx: number, firstBaseline: number, opts: { size: number; weight?: number; color?: string; mono?: boolean; lineHeight?: number }) {
  const lh = opts.lineHeight ?? opts.size * 1.3;
  return lines
    .map(
      (l, i) =>
        `<text x="${cx}" y="${firstBaseline + i * lh}" text-anchor="middle" font-family="${opts.mono ? MONO : FONT}" font-size="${opts.size}" font-weight="${opts.weight ?? 400}" fill="${opts.color ?? TEXT}" stroke="#ffffff" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${esc(l)}</text>`,
    )
    .join("");
}

const size = nodeSize;

function iconSvg(d: DeviceData, color: string, x: number, y: number, size = 27) {
  if (d.image) return `<image href="${esc(d.image)}" x="${x - size * 0.2}" y="${y - size * 0.2}" width="${size * 1.4}" height="${size * 1.4}" preserveAspectRatio="xMidYMid meet"/>`;
  const markup = renderToStaticMarkup(createElement(deviceIcon(d), { size, strokeWidth: 1.7, color }));
  return `<g transform="translate(${x},${y})">${markup}</g>`;
}

function nodeSvg(n: HubNode): string {
  const { w, h } = size(n);
  const { x, y } = n.position;
  if (n.type === "zone") {
    const c = n.data.color;
    const title = n.data.label.toUpperCase();
    const tw = title.length * 7.2 + 20;
    return (
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${tint(c, 6)}" stroke="${tint(c, 55)}" stroke-width="1.5" stroke-dasharray="6 5"/>` +
      `<rect x="${x + 12}" y="${y - 11}" width="${tw}" height="22" rx="11" fill="${c}"/>` +
      `<text x="${x + 12 + tw / 2}" y="${y + 4}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" letter-spacing="0.6" fill="#ffffff">${esc(title)}</text>`
    );
  }
  if (n.type === "point") return "";
  if (n.type === "chassis") {
    const c = deviceColor(n.data);
    const sub = n.data.sub ? n.data.sub.replace(/\n/g, " · ") : "";
    const tag = (n.data.vdomLabel ?? "VDOM").toUpperCase();
    const tw = tag.length * 6.4 + 16;
    return (
      `<rect x="${x}" y="${y + 2}" width="${w}" height="${h}" rx="18" fill="#000" opacity="0.05"/>` +
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${tint(c, 6)}" stroke="${tint(c, 45)}" stroke-width="1.5"/>` +
      `<line x1="${x}" y1="${y + 46}" x2="${x + w}" y2="${y + 46}" stroke="${tint(c, 28)}"/>` +
      `<rect x="${x + 12}" y="${y + 7}" width="32" height="32" rx="10" fill="${tint(c, 16)}" stroke="${tint(c, 38)}"/>` +
      iconSvg(n.data, c, x + 19.5, y + 14.5, 17) +
      `<text x="${x + 54}" y="${y + (sub ? 21 : 27)}" font-family="${FONT}" font-size="12.5" font-weight="600" fill="${TEXT}">${esc(n.data.label)}</text>` +
      (sub ? `<text x="${x + 54}" y="${y + 35}" font-family="${MONO}" font-size="10.5" fill="${MUTED}">${esc(sub)}</text>` : "") +
      `<rect x="${x + w - 12 - tw}" y="${y + 14}" width="${tw}" height="18" rx="9" fill="${tint(c, 18)}"/>` +
      `<text x="${x + w - 12 - tw / 2}" y="${y + 26.5}" text-anchor="middle" font-family="${FONT}" font-size="10" font-weight="700" letter-spacing="0.5" fill="${c}">${esc(tag)}</text>`
    );
  }
  if (n.type === "vdom") {
    const c = n.data.color ?? "#6366f1";
    const sub = n.data.sub ? n.data.sub.split("\n") : [];
    return (
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="#ffffff" stroke="${tint(c, 55)}" stroke-width="1.5"/>` +
      `<path d="M${x + 1},${y + 28} V${y + 12} Q${x + 1},${y + 1} ${x + 12},${y + 1} H${x + w - 12} Q${x + w - 1},${y + 1} ${x + w - 1},${y + 12} V${y + 28} Z" fill="${tint(c, 14)}"/>` +
      `<circle cx="${x + 14}" cy="${y + 14.5}" r="4" fill="${c}"/>` +
      `<text x="${x + 24}" y="${y + 18.5}" font-family="${FONT}" font-size="12" font-weight="600" fill="${TEXT}">${esc(n.data.label)}</text>` +
      sub.map((l, k) => `<text x="${x + 10}" y="${y + 44 + k * 14}" font-family="${MONO}" font-size="10.5" fill="${MUTED}">${esc(l)}</text>`).join("")
    );
  }
  if (n.type === "note") {
    const lines = wrap(n.data.label, Math.max(8, Math.floor((w - 24) / 6.6)));
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#fef3c7" stroke="#fcd34d"/>` + lines.map((l, i) => `<text x="${x + 12}" y="${y + 22 + i * 17}" font-family="${FONT}" font-size="12.5" fill="#451a03">${esc(l)}</text>`).join("");
  }
  if (n.type === "device") {
    const c = deviceColor(n.data);
    const tx = x + (w - 58) / 2;
    const label = wrap(n.data.label, 18);
    const sub = n.data.sub ? wrap(n.data.sub, 20) : [];
    return (
      `<rect x="${tx}" y="${y + 1.5}" width="58" height="58" rx="16" fill="#000" opacity="0.06"/>` +
      `<rect x="${tx}" y="${y}" width="58" height="58" rx="16" fill="${n.data.image ? "#ffffff" : tint(c, 12)}" stroke="${tint(c, 38)}"/>` +
      iconSvg(n.data, c, tx + 15.5, y + 15.5) +
      textBlock(label, x + w / 2, y + 58 + 18, { size: 12, weight: 600 }) +
      (sub.length ? textBlock(sub, x + w / 2, y + 58 + 18 + label.length * 15.6 + 1, { size: 10.5, color: MUTED, mono: true, lineHeight: 13 }) : "")
    );
  }
  // forme
  const c = n.data.color ?? "#6366f1";
  const fill = tint(c, 12);
  const stroke = tint(c, 70);
  const sx = (px: number) => x + (px / 100) * w;
  const sy = (py: number) => y + (py / 100) * h;
  let shape = "";
  switch (n.data.shape) {
    case "rect":
    case "rounded":
    case "pill": {
      const rx = n.data.shape === "pill" ? h / 2 : n.data.shape === "rounded" ? 12 : 3;
      shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
      break;
    }
    case "ellipse":
      shape = `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
      break;
    case "diamond":
      shape = `<polygon points="${sx(50)},${sy(0)} ${sx(100)},${sy(50)} ${sx(50)},${sy(100)} ${sx(0)},${sy(50)}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
      break;
    case "parallelogram":
      shape = `<polygon points="${sx(14)},${sy(0)} ${sx(100)},${sy(0)} ${sx(86)},${sy(100)} ${sx(0)},${sy(100)}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
      break;
    case "document":
      shape = `<path d="M${sx(0)},${sy(0)} H${sx(100)} V${sy(84)} C${sx(75)},${sy(72)} ${sx(60)},${sy(104)} ${sx(40)},${sy(94)} C${sx(25)},${sy(86)} ${sx(12)},${sy(90)} ${sx(0)},${sy(96)} Z" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
      break;
    case "cylinder":
      shape =
        `<path d="M${sx(0)},${sy(12)} C${sx(0)},${sy(-3)} ${sx(100)},${sy(-3)} ${sx(100)},${sy(12)} V${sy(88)} C${sx(100)},${sy(103)} ${sx(0)},${sy(103)} ${sx(0)},${sy(88)} Z" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>` +
        `<path d="M${sx(0)},${sy(12)} C${sx(0)},${sy(27)} ${sx(100)},${sy(27)} ${sx(100)},${sy(12)}" fill="none" stroke="${stroke}" stroke-width="1.5"/>`;
      break;
    default:
      shape = "";
  }
  const isText = n.data.shape === "text";
  const fs = isText ? 14 : 12.5;
  const lines = wrap(n.data.label, Math.max(6, Math.floor((w - 24) / (fs * 0.55))));
  const lh = fs * 1.35;
  const top = y + h / 2 - ((lines.length - 1) * lh) / 2 + fs * 0.35 + (n.data.shape === "cylinder" ? 6 : 0);
  return shape + textBlock(lines, x + w / 2, top, { size: fs, weight: 500, lineHeight: lh });
}

function edgeSvg(e: HubEdge, byId: Map<string, HubNode>, markers: Set<string>): { path: string; label: string } {
  const s = byId.get(e.source);
  const t = byId.get(e.target);
  if (!s || !t) return { path: "", label: "" };
  const d = { path: "smooth", arrow: "none", ...(e.data ?? {}) } as NonNullable<HubEdge["data"]>;
  const r = edgeRoute(e, s, t);
  const color = d.color ?? "#64748b";
  const mid = `arrow-${color.replace("#", "")}`;
  if (d.arrow !== "none") markers.add(color);
  let out = `<path d="${r.d}" fill="none" stroke="${color}" stroke-width="${d.width ?? 1.75}"${d.dashed || d.animated ? ' stroke-dasharray="6 5"' : ""}${d.arrow !== "none" ? ` marker-end="url(#${mid})"` : ""}${d.arrow === "both" ? ` marker-start="url(#${mid})"` : ""} stroke-linejoin="round" stroke-linecap="round"/>`;
  if (d.linkType === "trunk") out += `<path d="${r.d}" fill="none" stroke="#ffffff" stroke-width="${Math.max(1, (d.width ?? 3) / 3)}"/>`;
  let label = "";
  if (d.label) {
    const w = d.label.length * 6.4 + 18;
    label = `<rect x="${r.label.x - w / 2}" y="${r.label.y - 10}" width="${w}" height="20" rx="10" fill="#ffffff" stroke="${tint(color, 40)}"/><text x="${r.label.x}" y="${r.label.y + 4}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="500" fill="${TEXT}">${esc(d.label)}</text>`;
  }
  const port = (text: string | undefined, fromEnd: boolean) => {
    if (!text) return "";
    const p = alongPath(r.points.length ? r.points : [r.start, r.end], 26, fromEnd);
    const w = text.length * 5.9 + 10;
    return `<rect x="${p.x - w / 2}" y="${p.y - 8}" width="${w}" height="16" rx="4" fill="#ffffff" stroke="${tint(color, 30)}"/><text x="${p.x}" y="${p.y + 3.5}" text-anchor="middle" font-family="${MONO}" font-size="9.5" fill="${MUTED}">${esc(text)}</text>`;
  };
  return { path: out, label: label + port(d.sourceLabel, false) + port(d.targetLabel, true) };
}

export function sceneToSvg(rawNodes: HubNode[], edges: HubEdge[], title?: string): { svg: string; width: number; height: number } {
  if (!rawNodes.length) throw new Error("Il diagramma è vuoto");
  const nodes = absolutize(rawNodes);
  const pad = 32;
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
  const width = Math.ceil(maxX - minX + pad * 2);
  const height = Math.ceil(maxY - minY + pad * 2);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const markers = new Set<string>();
  const zones = nodes.filter((n) => n.type === "zone");
  const boxes = nodes.filter((n) => n.type === "chassis" || n.type === "vdom");
  const others = nodes.filter((n) => n.type !== "zone" && n.type !== "chassis" && n.type !== "vdom");
  const drawn = edges.map((e) => edgeSvg(e, byId, markers));
  // ordine: zone, firewall con VDOM, cavi, dispositivi, etichette dei cavi (sempre sopra a tutto)
  const body = zones.map(nodeSvg).join("") + boxes.map(nodeSvg).join("") + drawn.map((d) => d.path).join("") + others.map(nodeSvg).join("") + drawn.map((d) => d.label).join("");
  const defs = [...markers]
    .map((c) => `<marker id="arrow-${c.replace("#", "")}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`)
    .join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX - pad} ${minY - pad} ${width} ${height}">` +
    (title ? `<title>${esc(title)}</title>` : "") +
    `<defs>${defs}</defs><rect x="${minX - pad}" y="${minY - pad}" width="${width}" height="${height}" fill="#ffffff"/>${body}</svg>`;
  return { svg, width, height };
}

/** Converte l'SVG in PNG (data URL) disegnandolo su un canvas. */
export function svgToPng(svg: string, width: number, height: number, scale = 2): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(width * scale);
      canvas.height = Math.ceil(height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Canvas non disponibile"));
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("Impossibile generare l'immagine"));
    img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
  });
}

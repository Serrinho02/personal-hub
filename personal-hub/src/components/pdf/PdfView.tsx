/**
 * PDF negli appunti: lettura con pdf.js e annotazioni (evidenziatore, penna, testo, correttore, commenti).
 * Il file originale non viene mai modificato: le annotazioni stanno nell'elemento dell'appunto e si
 * possono esportare in una copia del PDF.
 */
import clsx from "clsx";
import { Eraser, ExternalLink, FileDown, Highlighter, Loader2, MessageSquare, MousePointer2, PanelRight, PenLine, Redo2, Square, Trash2, Type, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { getDocument, GlobalWorkerOptions, TextLayer, type PDFDocumentProxy, type PageViewport } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { newId } from "../../core/ids";
import type { Note, PdfAnnotation } from "../../core/types";
import { asHubError, backend } from "../../lib/backend";
import { fileToBase64, readAttachment } from "../../lib/files";
import { useHub } from "../../store/hub";
import { toast } from "../../store/ui";
import { Menu, MenuItem } from "../ui";
import { exportAnnotatedPdf, type PageGeom } from "./exportPdf";

GlobalWorkerOptions.workerSrc = workerUrl;
const ASSETS = new URL("./pdfjs/", document.baseURI).href;

type Tool = "select" | "highlight" | "ink" | "text" | "cover" | "comment" | "eraser";
type Rect = { x: number; y: number; w: number; h: number };

const COLORS = ["#FFD400", "#5FD068", "#4FC3F7", "#FF6FAE", "#E53935", "#1E66F5", "#111111"];
const DEFAULT_COLOR: Record<Tool, string> = { select: "#FFD400", highlight: "#FFD400", ink: "#E53935", text: "#1E66F5", cover: "#FFFFFF", comment: "#FF9F1C", eraser: "#000000" };
const WIDTHS = [0.0018, 0.0035, 0.007];

const TOOLS: { id: Tool; label: string; key: string; icon: ReactNode }[] = [
  { id: "select", label: "Seleziona e sposta", key: "V", icon: <MousePointer2 size={15} /> },
  { id: "highlight", label: "Evidenzia: seleziona il testo o trascina un riquadro", key: "H", icon: <Highlighter size={15} /> },
  { id: "ink", label: "Penna: scrivi o disegna a mano libera", key: "P", icon: <PenLine size={15} /> },
  { id: "text", label: "Testo: clic dove vuoi scrivere", key: "T", icon: <Type size={15} /> },
  { id: "cover", label: "Correttore: copri un'area (poi scrivici sopra con Testo)", key: "B", icon: <Square size={15} /> },
  { id: "comment", label: "Commento: clic per aggiungere una nota", key: "C", icon: <MessageSquare size={15} /> },
  { id: "eraser", label: "Gomma: clic su un'annotazione per eliminarla", key: "E", icon: <Eraser size={15} /> },
];

const bbox = (a: PdfAnnotation): Rect | undefined => {
  if (a.rect) return a.rect;
  const rs = a.rects ?? [];
  const pts = a.points ?? [];
  if (rs.length) {
    const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
    return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
  }
  if (pts.length) {
    const x = Math.min(...pts.map((p) => p.x)), y = Math.min(...pts.map((p) => p.y));
    return { x, y, w: Math.max(...pts.map((p) => p.x)) - x, h: Math.max(...pts.map((p) => p.y)) - y };
  }
};

/** Unisce i rettangoli della selezione che stanno sulla stessa riga. */
function mergeLineRects(rects: Rect[]): Rect[] {
  const sorted = [...rects].filter((r) => r.w > 0.0005 && r.h > 0.0005).sort((a, b) => a.y - b.y || a.x - b.x);
  const out: Rect[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.y - r.y) < r.h * 0.5 && r.x <= last.x + last.w + 0.01) {
      const x2 = Math.max(last.x + last.w, r.x + r.w);
      const y2 = Math.max(last.y + last.h, r.y + r.h);
      last.x = Math.min(last.x, r.x);
      last.y = Math.min(last.y, r.y);
      last.w = x2 - last.x;
      last.h = y2 - last.y;
    } else out.push({ ...r });
  }
  return out;
}

// ------------------------------------------------------------------ una pagina

interface PageProps {
  doc: PDFDocumentProxy;
  index: number;
  base: PageViewport;
  scale: number;
  tool: Tool;
  color: string;
  width: number;
  items: PdfAnnotation[];
  selected?: string;
  editing?: string;
  onAdd: (a: PdfAnnotation) => void;
  onChange: (id: string, patch: Partial<PdfAnnotation>, commit?: boolean) => void;
  onRemove: (id: string) => void;
  onSelect: (id?: string) => void;
  onEdit: (id?: string) => void;
}

function PdfPage({ doc, index, base, scale, tool, color, width, items, selected, editing, onAdd, onChange, onRemove, onSelect, onEdit }: PageProps) {
  const W = base.width * scale;
  const H = base.height * scale;
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(index < 2);
  const [rendered, setRendered] = useState(false);
  const [draft, setDraft] = useState<{ kind: "rect" | "ink"; start: { x: number; y: number }; points: { x: number; y: number }[] } | null>(null);
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let task: { cancel(): void; promise: Promise<void> } | undefined;
    let tl: TextLayer | undefined;
    (async () => {
      const page = await doc.getPage(index + 1);
      if (cancelled || !canvas.current) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const vp = page.getViewport({ scale: scale * dpr });
      const c = canvas.current;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      task = page.render({ canvas: c, viewport: vp });
      await task.promise.catch(() => undefined);
      if (cancelled) return;
      setRendered(true);
      const box = textLayer.current;
      if (!box) return;
      box.replaceChildren();
      box.style.setProperty("--total-scale-factor", String(scale));
      box.style.setProperty("--scale-factor", String(scale));
      tl = new TextLayer({ textContentSource: page.streamTextContent(), container: box, viewport: page.getViewport({ scale }) });
      await tl.render().catch(() => undefined);
      const end = document.createElement("div");
      end.className = "endOfContent";
      box.append(end);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
      tl?.cancel();
    };
  }, [doc, index, scale, visible]);

  const point = (e: { clientX: number; clientY: number }) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };

  const base0 = (type: PdfAnnotation["type"]): PdfAnnotation => ({ id: newId(), page: index + 1, type, color, createdAt: new Date().toISOString() });

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("[data-annot]")) return; // gestito dall'annotazione
    const p = point(e);
    if (tool === "select" || tool === "eraser") {
      if (target.tagName !== "SPAN") onSelect(undefined);
      return;
    }
    if (tool === "highlight" && target.tagName === "SPAN") return; // selezione del testo nativa
    if (tool === "text") {
      e.preventDefault();
      const a = { ...base0("text"), rect: { x: p.x, y: p.y, w: Math.min(0.4, 1 - p.x), h: 0.03 }, text: "", size: 0.016 };
      onAdd(a);
      onSelect(a.id);
      onEdit(a.id);
      return;
    }
    if (tool === "comment") {
      e.preventDefault();
      const a = { ...base0("comment"), rect: { x: p.x, y: p.y, w: 0, h: 0 }, text: "" };
      onAdd(a);
      onSelect(a.id);
      onEdit(a.id);
      return;
    }
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDraft({ kind: tool === "ink" ? "ink" : "rect", start: p, points: [p] });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (drag.current) {
      const p = point(e);
      const a = items.find((x) => x.id === drag.current!.id);
      if (!a?.rect) return;
      // il primo movimento registra lo stato per poterlo annullare
      onChange(a.id, { rect: { ...a.rect, x: Math.min(0.99, Math.max(0, p.x - drag.current.dx)), y: Math.min(0.99, Math.max(0, p.y - drag.current.dy)) } }, !drag.current.moved);
      drag.current.moved = true;
      return;
    }
    if (!draft) return;
    const p = point(e);
    setDraft((d) => d && { ...d, points: d.kind === "ink" ? [...d.points, p] : [d.start, p] });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (drag.current) {
      drag.current = null;
      return;
    }
    if (draft) {
      const d = draft;
      setDraft(null);
      if (d.kind === "ink") {
        if (d.points.length > 1) onAdd({ ...base0("ink"), points: d.points.map((p) => ({ x: +p.x.toFixed(4), y: +p.y.toFixed(4) })), width });
      } else {
        const [a, b] = [d.start, d.points[d.points.length - 1]];
        const r = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
        if (r.w * W > 4 && r.h * H > 4) onAdd(tool === "cover" ? { ...base0("cover"), rect: r } : { ...base0("highlight"), rects: [r] });
      }
      return;
    }
    if (tool === "highlight") {
      // evidenzia il testo selezionato in questa pagina
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount || !textLayer.current?.contains(sel.anchorNode)) return;
      const box = wrap.current!.getBoundingClientRect();
      const rects = mergeLineRects(
        Array.from(sel.getRangeAt(0).getClientRects())
          .map((r) => ({ x: (r.left - box.left) / box.width, y: (r.top - box.top) / box.height, w: r.width / box.width, h: r.height / box.height }))
          .filter((r) => r.x + r.w > 0 && r.x < 1 && r.y + r.h > 0 && r.y < 1),
      );
      const text = sel.toString().replace(/\s+/g, " ").trim();
      sel.removeAllRanges();
      if (rects.length) onAdd({ ...base0("highlight"), rects, text });
    }
    void e;
  };

  const startMove = (a: PdfAnnotation, e: React.PointerEvent) => {
    if (tool === "eraser") {
      e.stopPropagation();
      onRemove(a.id);
      return;
    }
    if (tool !== "select" && !(a.type === "comment" || a.type === "text")) return;
    e.stopPropagation();
    onSelect(a.id);
    if (editing === a.id || !a.rect) return;
    const p = point(e);
    drag.current = { id: a.id, dx: p.x - a.rect.x, dy: p.y - a.rect.y, moved: false };
    wrap.current!.setPointerCapture(e.pointerId);
  };

  const shapesInteractive = tool === "select" || tool === "eraser";
  const draftRect = draft?.kind === "rect" && draft.points.length > 1 ? { x: Math.min(draft.start.x, draft.points[1].x), y: Math.min(draft.start.y, draft.points[1].y), w: Math.abs(draft.start.x - draft.points[1].x), h: Math.abs(draft.start.y - draft.points[1].y) } : null;
  const sel = items.find((a) => a.id === selected);
  const selBox = sel && sel.type !== "comment" && sel.type !== "text" ? bbox(sel) : undefined;

  return (
    <div
      ref={wrap}
      data-page={index + 1}
      className={clsx("relative mx-auto mb-5 select-none bg-white shadow-[0_1px_3px_rgba(0,0,0,.12),0_8px_24px_rgba(0,0,0,.08)]", tool !== "select" && tool !== "highlight" && "pdf-off")}
      style={{ width: W, height: H, cursor: tool === "ink" ? "crosshair" : tool === "text" ? "text" : tool === "cover" || tool === "comment" ? "crosshair" : tool === "eraser" ? "cell" : undefined, touchAction: tool === "ink" ? "none" : undefined }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label={`Pagina ${index + 1}`} />
      {!rendered && <div className="absolute inset-0 flex items-center justify-center text-[12px] text-neutral-400">Pagina {index + 1}…</div>}
      <svg className="pointer-events-none absolute inset-0 z-[1]" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {items.map((a) =>
          a.type === "highlight" ? (
            <g key={a.id} data-annot={a.id} style={{ mixBlendMode: "multiply" }} className={shapesInteractive ? "pointer-events-auto cursor-pointer" : ""} onPointerDown={(e) => startMove(a, e)}>
              {(a.rects ?? (a.rect ? [a.rect] : [])).map((r, i) => (
                <rect key={i} x={r.x * W} y={r.y * H} width={r.w * W} height={r.h * H} fill={a.color} fillOpacity={0.45} rx={1.5} />
              ))}
            </g>
          ) : a.type === "cover" && a.rect ? (
            <rect key={a.id} data-annot={a.id} className={shapesInteractive ? "pointer-events-auto cursor-pointer" : ""} onPointerDown={(e) => startMove(a, e)} x={a.rect.x * W} y={a.rect.y * H} width={a.rect.w * W} height={a.rect.h * H} fill={a.color || "#fff"} />
          ) : a.type === "ink" && a.points ? (
            <g key={a.id} data-annot={a.id} className={shapesInteractive ? "pointer-events-auto cursor-pointer" : ""} onPointerDown={(e) => startMove(a, e)}>
              <polyline points={a.points.map((p) => `${p.x * W},${p.y * H}`).join(" ")} fill="none" stroke="transparent" strokeWidth={Math.max(10, (a.width ?? 0.0035) * W * 3)} style={{ pointerEvents: shapesInteractive ? "stroke" : "none" }} />
              <polyline points={a.points.map((p) => `${p.x * W},${p.y * H}`).join(" ")} fill="none" stroke={a.color} strokeWidth={(a.width ?? 0.0035) * W} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          ) : null,
        )}
        {draftRect && <rect x={draftRect.x * W} y={draftRect.y * H} width={draftRect.w * W} height={draftRect.h * H} fill={tool === "cover" ? "#fff" : color} fillOpacity={tool === "cover" ? 1 : 0.4} stroke={tool === "cover" ? "#999" : "none"} strokeDasharray="4 3" />}
        {draft?.kind === "ink" && <polyline points={draft.points.map((p) => `${p.x * W},${p.y * H}`).join(" ")} fill="none" stroke={color} strokeWidth={width * W} strokeLinecap="round" strokeLinejoin="round" />}
        {selBox && <rect x={selBox.x * W - 3} y={selBox.y * H - 3} width={selBox.w * W + 6} height={selBox.h * H + 6} fill="none" stroke="#4f46e5" strokeDasharray="4 3" rx={3} />}
      </svg>
      <div ref={textLayer} className="pdf-text" />
      {items.map((a) =>
        a.type === "text" && a.rect ? (
          <div
            key={a.id}
            data-annot={a.id}
            onPointerDown={(e) => startMove(a, e)}
            onDoubleClick={() => onEdit(a.id)}
            className={clsx("absolute z-[3] rounded-sm", selected === a.id ? "outline outline-1 outline-dashed outline-indigo-500" : tool === "select" && "hover:outline hover:outline-1 hover:outline-dashed hover:outline-neutral-400", tool === "select" && editing !== a.id && "cursor-move", tool === "eraser" && "cursor-pointer")}
            style={{ left: a.rect.x * W, top: a.rect.y * H, width: a.rect.w * W, color: a.color, fontSize: (a.size ?? 0.016) * H, lineHeight: 1.15, fontFamily: "Helvetica, Arial, sans-serif" }}
          >
            {editing === a.id ? (
              <textarea
                autoFocus
                aria-label="Testo sul PDF"
                defaultValue={a.text}
                rows={Math.max(1, (a.text ?? "").split("\n").length)}
                onPointerDown={(e) => e.stopPropagation()}
                onInput={(e) => {
                  const t = e.currentTarget;
                  t.style.height = "auto";
                  t.style.height = t.scrollHeight + "px";
                }}
                onBlur={(e) => {
                  const text = e.currentTarget.value;
                  onEdit(undefined);
                  if (!text.trim()) onRemove(a.id);
                  else if (text !== a.text) onChange(a.id, { text }, true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") e.currentTarget.blur();
                  e.stopPropagation();
                }}
                className="block w-full resize-none overflow-hidden bg-white/60 p-0 outline-none"
                style={{ color: a.color, font: "inherit", lineHeight: "inherit" }}
              />
            ) : (
              <div className="whitespace-pre-wrap break-words">{a.text}</div>
            )}
          </div>
        ) : a.type === "comment" && a.rect ? (
          <div key={a.id} data-annot={a.id} className="absolute z-[4]" style={{ left: a.rect.x * W, top: a.rect.y * H }}>
            <button
              type="button"
              title={a.text || "Commento"}
              aria-label="Commento"
              onPointerDown={(e) => startMove(a, e)}
              onClick={() => tool !== "eraser" && onEdit(editing === a.id ? undefined : a.id)}
              className={clsx("flex h-6 w-6 -translate-x-1 -translate-y-1 items-center justify-center rounded-md rounded-bl-none text-white shadow-md", selected === a.id && "ring-2 ring-indigo-500 ring-offset-1")}
              style={{ background: a.color }}
            >
              <MessageSquare size={13} fill="currentColor" />
            </button>
            {editing === a.id && (
              <div className="absolute left-6 top-0 w-64 rounded-lg border border-line bg-panel p-2 text-text shadow-xl" onPointerDown={(e) => e.stopPropagation()}>
                <textarea
                  autoFocus
                  aria-label="Testo del commento"
                  defaultValue={a.text}
                  placeholder="Scrivi un commento…"
                  rows={4}
                  onBlur={(e) => {
                    const text = e.currentTarget.value;
                    if (text !== a.text) onChange(a.id, { text }, true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
                      e.currentTarget.blur();
                      onEdit(undefined);
                    }
                    e.stopPropagation();
                  }}
                  className="w-full resize-none rounded-md border border-line bg-panel-2 p-2 text-[13px] outline-none focus:border-accent"
                />
                <div className="mt-1 flex items-center justify-between text-[11px] text-faint">
                  <span>{new Date(a.createdAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}</span>
                  <span className="flex gap-1">
                    <button type="button" className="rounded px-1.5 py-0.5 text-red-600 hover:bg-hover" onClick={() => onRemove(a.id)}>
                      Elimina
                    </button>
                    <button type="button" className="rounded bg-accent px-2 py-0.5 text-white" onClick={() => onEdit(undefined)}>
                      Fatto
                    </button>
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : null,
      )}
    </div>
  );
}

// ------------------------------------------------------------------ vista completa

function toBase64(bytes: Uint8Array): Promise<string> {
  return fileToBase64(new Blob([bytes as BlobPart], { type: "application/pdf" }));
}

export default function PdfView({ note, header }: { note: Note; header: (extra: (close: () => void) => ReactNode) => ReactNode }) {
  const update = useHub((s) => s.updateNote);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState<PageViewport[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState(0);
  const [tool, setTool] = useState<Tool>("highlight");
  const [colors, setColors] = useState(DEFAULT_COLOR);
  const [width, setWidth] = useState(WIDTHS[1]);
  const [annots, setAnnots] = useState<PdfAnnotation[]>(() => note.annotations ?? []);
  const [selected, setSelected] = useState<string>();
  const [editing, setEditing] = useState<string>();
  const [panel, setPanel] = useState(() => window.innerWidth >= 1500);
  const [current, setCurrent] = useState(1);
  const [busy, setBusy] = useState(false);
  const original = useRef<ArrayBuffer | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const history = useRef<{ past: PdfAnnotation[][]; future: PdfAnnotation[][] }>({ past: [], future: [] });
  const dirty = useRef(false);
  const latest = useRef(annots);
  latest.current = annots;

  // caricamento del documento
  useEffect(() => {
    let cancelled = false;
    let loaded: PDFDocumentProxy | undefined;
    (async () => {
      try {
        if (!note.file) throw new Error("File PDF mancante");
        const bytes = await readAttachment(note.file.target);
        original.current = bytes.slice(0);
        loaded = await getDocument({ data: new Uint8Array(bytes), cMapUrl: ASSETS + "cmaps/", cMapPacked: true, standardFontDataUrl: ASSETS + "standard_fonts/", wasmUrl: ASSETS + "wasm/", enableXfa: false }).promise;
        if (cancelled) return;
        const vps: PageViewport[] = [];
        for (let i = 1; i <= loaded.numPages; i++) vps.push((await loaded.getPage(i)).getViewport({ scale: 1 }));
        if (cancelled) return;
        setPages(vps);
        setDoc(loaded);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
      loaded?.loadingTask.destroy();
    };
  }, [note.file]);

  // adatta alla larghezza al primo caricamento
  const fit = useCallback(() => {
    const el = scroller.current;
    if (!el || !pages.length) return;
    const w = el.clientWidth - 48;
    setScale(Math.max(0.4, Math.min(2.5, w / Math.max(...pages.map((p) => p.width)))));
  }, [pages]);
  useEffect(() => {
    if (pages.length && !scale) fit();
  }, [pages, scale, fit]);

  // salvataggio (con un attimo di ritardo mentre si disegna o si scrive)
  useEffect(() => {
    if (!dirty.current) return;
    const t = window.setTimeout(() => {
      dirty.current = false;
      update(note.id, { annotations: latest.current });
    }, 500);
    return () => window.clearTimeout(t);
  }, [annots, note.id, update]);
  useEffect(
    () => () => {
      if (dirty.current) useHub.getState().updateNote(note.id, { annotations: latest.current });
    },
    [note.id],
  );

  const commit = useCallback((next: PdfAnnotation[], record = true) => {
    if (record) {
      history.current.past.push(latest.current);
      if (history.current.past.length > 100) history.current.past.shift();
      history.current.future = [];
    }
    dirty.current = true;
    setAnnots(next);
  }, []);

  const add = useCallback((a: PdfAnnotation) => commit([...latest.current, a]), [commit]);
  const remove = useCallback(
    (id: string) => {
      commit(latest.current.filter((a) => a.id !== id));
      setSelected((s) => (s === id ? undefined : s));
      setEditing((s) => (s === id ? undefined : s));
    },
    [commit],
  );
  const change = useCallback(
    (id: string, patch: Partial<PdfAnnotation>, record = true) => {
      commit(
        latest.current.map((a) => (a.id === id ? { ...a, ...patch } : a)),
        record,
      );
    },
    [commit],
  );
  const undo = useCallback(() => {
    const prev = history.current.past.pop();
    if (!prev) return;
    history.current.future.push(latest.current);
    dirty.current = true;
    setAnnots(prev);
  }, []);
  const redo = useCallback(() => {
    const next = history.current.future.pop();
    if (!next) return;
    history.current.past.push(latest.current);
    dirty.current = true;
    setAnnots(next);
  }, []);
  const select = useCallback((id?: string) => setSelected(id), []);

  // scorciatoie
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable=true]")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selected) {
        e.preventDefault();
        remove(selected);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tl = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (tl && scroller.current?.closest("body")) setTool(tl.id);
      if (e.key === "Escape") {
        setSelected(undefined);
        setEditing(undefined);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [undo, redo, remove, selected]);

  // pagina corrente mentre si scorre
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const mid = el.getBoundingClientRect().top + el.clientHeight / 3;
    for (const p of el.querySelectorAll<HTMLElement>("[data-page]")) {
      const r = p.getBoundingClientRect();
      if (r.top <= mid && r.bottom >= mid) {
        setCurrent(Number(p.dataset.page));
        break;
      }
    }
  };
  const goTo = (page: number, id?: string) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-page="${page}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (id) setSelected(id);
  };

  const zoom = (f: number) => setScale((s) => Math.max(0.3, Math.min(4, +(s * f).toFixed(3))));

  const geoms = (): PageGeom[] =>
    pages.map((vp) => ({ width: vp.width, height: vp.height, rotation: vp.rotation, toPdf: (x: number, y: number) => vp.convertToPdfPoint(x, y) as [number, number] }));

  const exportPdf = async () => {
    if (!original.current) return;
    setBusy(true);
    try {
      const out = await exportAnnotatedPdf(original.current.slice(0), latest.current, geoms(), useHub.getState().settings.userName || "Personal Hub");
      const name = `${(note.title || "documento").replace(/[<>:"/\\|?*]/g, "_")} (annotato)`;
      if (await backend().exportBinary(name, await toBase64(out), "pdf", "PDF")) toast("success", "PDF con annotazioni esportato");
    } catch (e) {
      toast("error", asHubError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const byPage = useMemo(() => {
    const m = new Map<number, PdfAnnotation[]>();
    for (const a of annots) m.set(a.page, [...(m.get(a.page) ?? []), a]);
    return m;
  }, [annots]);

  const listed = [...annots].sort((a, b) => a.page - b.page || (bbox(a)?.y ?? 0) - (bbox(b)?.y ?? 0));
  const color = colors[tool];
  const setColor = (c: string) => {
    setColors((s) => ({ ...s, [tool]: c }));
    if (selected) {
      const a = annots.find((x) => x.id === selected);
      if (a && a.type !== "cover") change(selected, { color: c });
    }
  };

  const extra = (close: () => void) => (
    <>
      <MenuItem icon={<FileDown size={14} />} onClick={() => (close(), exportPdf())}>
        Esporta PDF con annotazioni
      </MenuItem>
      <MenuItem
        icon={<ExternalLink size={14} />}
        onClick={async () => {
          close();
          try {
            if (note.file) await backend().openAttachment(note.file.target);
          } catch (e) {
            toast("error", asHubError(e).message);
          }
        }}
      >
        Apri l'originale con l'app predefinita
      </MenuItem>
      <div className="my-1 border-t border-line" />
    </>
  );

  return (
    <div className="flex h-full min-h-0">
      <div ref={scroller} onScroll={onScroll} className="min-w-0 flex-1 overflow-auto bg-panel-2" onWheel={(e) => e.ctrlKey && (e.preventDefault(), zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1))}>
        <div className="mx-auto max-w-[820px] px-12 pt-6">{header(extra)}</div>
        <div className="sticky top-0 z-20 mb-4 flex justify-center px-4 pt-2">
          <div role="toolbar" aria-label="Strumenti PDF" className="glass flex flex-wrap items-center gap-1 rounded-xl border border-line px-1.5 py-1 shadow-lg">
            {TOOLS.map((t) => (
              <button key={t.id} type="button" title={`${t.label} (${t.key})`} aria-label={t.label} aria-pressed={tool === t.id} onClick={() => setTool(t.id)} className={clsx("flex h-8 w-8 items-center justify-center rounded-lg", tool === t.id ? "bg-accent text-white" : "text-muted hover:bg-hover")}>
                {t.icon}
              </button>
            ))}
            <span className="mx-1 h-5 w-px bg-line" />
            <Menu
              width={196}
              trigger={(open) => (
                <button type="button" title="Colore e spessore" aria-label="Colore e spessore" onClick={open} disabled={tool === "cover" || tool === "eraser"} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-hover disabled:opacity-30">
                  <span className="h-[18px] w-[18px] rounded-full border border-black/15" style={{ background: tool === "cover" ? "#fff" : color }} />
                </button>
              )}
            >
              {(close) => (
                <div className="p-1.5">
                  <div className="grid grid-cols-7 gap-1">
                    {COLORS.map((c) => (
                      <button key={c} type="button" title="Colore" aria-label={`Colore ${c}`} onClick={() => (setColor(c), close())} className={clsx("h-6 w-6 rounded-full border border-black/10", color === c && "ring-2 ring-accent ring-offset-1")} style={{ background: c }} />
                    ))}
                  </div>
                  {tool === "ink" && (
                    <div className="mt-2 flex gap-1 border-t border-line pt-2">
                      {WIDTHS.map((w, i) => (
                        <button key={w} type="button" title={["Sottile", "Media", "Spessa"][i]} onClick={() => (setWidth(w), close())} className={clsx("flex h-7 flex-1 items-center justify-center rounded-md", width === w ? "bg-accent-soft" : "hover:bg-hover")}>
                          <span className="rounded-full" style={{ width: 3 + i * 3, height: 3 + i * 3, background: color }} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Menu>
            <span className="mx-1 h-5 w-px bg-line" />
            <button type="button" title="Annulla (Ctrl+Z)" aria-label="Annulla" onClick={undo} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover">
              <Undo2 size={15} />
            </button>
            <button type="button" title="Ripeti (Ctrl+Y)" aria-label="Ripeti" onClick={redo} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover">
              <Redo2 size={15} />
            </button>
            {selected && (
              <button type="button" title="Elimina annotazione (Canc)" aria-label="Elimina annotazione" onClick={() => remove(selected)} className="flex h-8 w-8 items-center justify-center rounded-lg text-red-600 hover:bg-hover">
                <Trash2 size={15} />
              </button>
            )}
            <span className="mx-1 h-5 w-px bg-line" />
            <button type="button" aria-label="Riduci" title="Riduci (Ctrl+rotellina)" onClick={() => zoom(1 / 1.15)} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover">
              <ZoomOut size={15} />
            </button>
            <button type="button" title="Adatta alla larghezza" onClick={fit} className="h-8 min-w-12 rounded-lg px-1 text-[12px] tabular-nums text-muted hover:bg-hover">
              {Math.round(scale * 100)}%
            </button>
            <button type="button" aria-label="Ingrandisci" title="Ingrandisci" onClick={() => zoom(1.15)} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover">
              <ZoomIn size={15} />
            </button>
            <span className="px-1 text-[12px] tabular-nums text-faint">
              {current}/{pages.length || "…"}
            </span>
            <span className="mx-1 h-5 w-px bg-line" />
            <button type="button" title="Esporta una copia del PDF con le annotazioni" aria-label="Esporta PDF annotato" onClick={exportPdf} disabled={busy || !doc} className="flex h-8 w-8 items-center justify-center rounded-lg text-accent hover:bg-hover disabled:opacity-50">
              {busy ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}
            </button>
            <button type="button" title="Elenco annotazioni" aria-label="Elenco annotazioni" aria-pressed={panel} onClick={() => setPanel((p) => !p)} className={clsx("flex h-8 w-8 items-center justify-center rounded-lg", panel ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover")}>
              <PanelRight size={15} />
            </button>
          </div>
        </div>
        {error ? (
          <div className="mx-auto max-w-md rounded-xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-700">Impossibile aprire il PDF: {error}</div>
        ) : !doc || !scale ? (
          <div className="flex justify-center py-20 text-muted">
            <Loader2 className="animate-spin" />
          </div>
        ) : (
          <div className="px-6 pb-16">
            {pages.map((vp, i) => (
              <PdfPage
                key={i}
                doc={doc}
                index={i}
                base={vp}
                scale={scale}
                tool={tool}
                color={color}
                width={width}
                items={byPage.get(i + 1) ?? []}
                selected={selected}
                editing={editing}
                onAdd={add}
                onChange={change}
                onRemove={remove}
                onSelect={select}
                onEdit={setEditing}
              />
            ))}
          </div>
        )}
      </div>
      {panel && (
        <aside className="flex w-64 shrink-0 flex-col border-l border-line bg-panel" aria-label="Annotazioni">
          <div className="border-b border-line px-3 py-2.5 text-[12px] font-semibold">
            Annotazioni <span className="font-normal text-faint">{annots.length}</span>
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {listed.length === 0 ? (
              <div className="px-2 py-6 text-center text-[12px] leading-relaxed text-faint">
                Nessuna annotazione.
                <br />
                Seleziona del testo con l'evidenziatore, scrivi con la penna o aggiungi un commento.
              </div>
            ) : (
              listed.map((a) => (
                <div key={a.id} role="button" tabIndex={0} onClick={() => goTo(a.page, a.id)} onKeyDown={(e) => e.key === "Enter" && goTo(a.page, a.id)} className={clsx("group mb-1 flex gap-2 rounded-lg p-2 text-left text-[12px]", selected === a.id ? "bg-accent-soft" : "hover:bg-hover")}>
                  <span className="mt-0.5 h-3 w-3 shrink-0 rounded-sm border border-black/10" style={{ background: a.type === "cover" ? "#fff" : a.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[10.5px] uppercase tracking-wide text-faint">
                      {{ highlight: "Evidenziato", ink: "Disegno", text: "Testo", comment: "Commento", cover: "Correttore" }[a.type]} · p. {a.page}
                    </span>
                    <span className="line-clamp-3 break-words">{a.text || (a.type === "ink" ? "Tratto a mano libera" : a.type === "cover" ? "Area coperta" : a.type === "highlight" ? "Area evidenziata" : "—")}</span>
                  </span>
                  <button
                    type="button"
                    aria-label="Elimina annotazione"
                    onClick={(e) => {
                      e.stopPropagation();
                      remove(a.id);
                    }}
                    className="h-6 w-6 shrink-0 rounded text-faint opacity-0 hover:bg-panel-2 hover:text-red-600 group-hover:opacity-100"
                  >
                    <Trash2 size={12} className="mx-auto" />
                  </button>
                </div>
              ))
            )}
          </div>
          <div className="border-t border-line px-3 py-2 text-[10.5px] leading-snug text-faint">L'originale resta intatto: le annotazioni sono salvate a parte (cifrate se attivi la cifratura). «Esporta» crea una copia del PDF con tutto sopra.</div>
        </aside>
      )}
    </div>
  );
}

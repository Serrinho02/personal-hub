import clsx from "clsx";
import { Maximize2, Minus, Plus, Waypoints, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { buildGraph } from "../core/links";
import type { Note } from "../core/types";
import { useHub } from "../store/hub";

/** Grafo dei collegamenti tra pagine, come la «Graph view» di Obsidian. */
export function NoteGraph({ notes, focusId, title, onOpen, onClose }: { notes: Note[]; focusId?: string; title: string; onOpen: (id: string) => void; onClose: () => void }) {
  const projects = useHub((s) => s.projects);
  const pages = useMemo(() => notes.filter((n) => n.kind !== "folder"), [notes]);
  const [lonely, setLonely] = useState(false);
  const graph = useMemo(() => buildGraph(pages, lonely, focusId), [pages, lonely, focusId]);
  const byId = useMemo(() => new Map(pages.map((n) => [n.id, n])), [pages]);
  const [hover, setHover] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [graph.nodes.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // inquadra tutto all'apertura
  const fit = () => {
    const el = svgRef.current;
    if (!el || !graph.nodes.length) return setView({ x: 0, y: 0, k: 1 });
    const xs = graph.nodes.map((n) => n.x);
    const ys = graph.nodes.map((n) => n.y);
    const w = Math.max(...xs) - Math.min(...xs) + 160;
    const h = Math.max(...ys) - Math.min(...ys) + 120;
    const r = el.getBoundingClientRect();
    const k = Math.min(2, Math.max(0.2, Math.min(r.width / w, r.height / h)));
    setView({ k, x: -((Math.max(...xs) + Math.min(...xs)) / 2) * k, y: -((Math.max(...ys) + Math.min(...ys)) / 2) * k });
  };
  useEffect(fit, [graph]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose());
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose]);

  const neighbors = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const e of graph.edges) {
      (m.get(e.a) ?? m.set(e.a, new Set()).get(e.a)!).add(e.b);
      (m.get(e.b) ?? m.set(e.b, new Set()).get(e.b)!).add(e.a);
    }
    return m;
  }, [graph]);
  const lit = hover ?? focusId ?? null;
  const isLit = (id: string) => !lit || id === lit || neighbors.get(lit)?.has(id);
  const pos = new Map(graph.nodes.map((n) => [n.id, n]));
  const zoomBy = (f: number) => setView((v) => ({ x: v.x * f, y: v.y * f, k: Math.min(4, Math.max(0.15, v.k * f)) }));

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-6 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="Grafo dei collegamenti" className="anim-fade flex h-full max-h-[860px] w-full max-w-[1200px] flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <Waypoints size={16} className="text-accent" />
          <div className="min-w-0 flex-1 truncate text-[14px] font-semibold">
            Grafo · {title} <span className="ml-1 text-[12px] font-normal text-muted">{graph.nodes.length} pagine · {graph.edges.length} collegamenti</span>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-[12.5px] text-muted">
            <input type="checkbox" checked={lonely} onChange={(e) => setLonely(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--accent)]" />
            Anche le pagine senza collegamenti
          </label>
          <button type="button" aria-label="Chiudi" title="Chiudi (Esc)" onClick={onClose} className="ml-2 flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-text">
            <X size={15} />
          </button>
        </div>
        <div className="relative min-h-0 flex-1 bg-[radial-gradient(circle_at_1px_1px,var(--line)_1px,transparent_0)] [background-size:22px_22px]">
          {graph.nodes.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center text-muted">
              <Waypoints size={28} className="text-faint" />
              <div className="text-[14px] font-semibold text-text">Ancora nessun collegamento</div>
              <div className="max-w-sm text-[13px]">Dentro una pagina scrivi «[[» e il titolo di un'altra pagina per collegarle: qui comparirà la rete dei tuoi appunti.</div>
            </div>
          ) : (
            <svg
              ref={svgRef}
              className="h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
              onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12)}
              onPointerDown={(e) => {
                if ((e.target as Element).closest("[data-node]")) return;
                drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => drag.current && setView((v) => ({ ...v, x: drag.current!.vx + e.clientX - drag.current!.x, y: drag.current!.vy + e.clientY - drag.current!.y }))}
              onPointerUp={() => (drag.current = null)}
            >
              <g transform={`translate(${size.w / 2 + view.x} ${size.h / 2 + view.y}) scale(${view.k})`}>
                {graph.edges.map((e) => {
                  const a = pos.get(e.a)!;
                  const b = pos.get(e.b)!;
                  const on = lit && (e.a === lit || e.b === lit);
                  return <line key={e.a + e.b} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={on ? "var(--accent)" : "var(--faint)"} strokeOpacity={on ? 0.9 : lit ? 0.18 : 0.5} strokeWidth={on ? 1.8 / Math.sqrt(view.k) : 1 / Math.sqrt(view.k)} />;
                })}
                {graph.nodes.map((n) => {
                  const note = byId.get(n.id);
                  const color = note?.projectId ? (projects[note.projectId]?.color ?? "var(--accent)") : "var(--muted)";
                  const r = 5 + Math.min(10, Math.sqrt(n.degree) * 2.6);
                  const focus = n.id === focusId;
                  return (
                    <g
                      key={n.id}
                      data-node={n.id}
                      role="button"
                      aria-label={n.title}
                      tabIndex={0}
                      transform={`translate(${n.x} ${n.y})`}
                      onMouseEnter={() => setHover(n.id)}
                      onMouseLeave={() => setHover(null)}
                      onClick={() => onOpen(n.id)}
                      onKeyDown={(e) => e.key === "Enter" && onOpen(n.id)}
                      className={clsx("cursor-pointer outline-none transition-opacity", !isLit(n.id) && "opacity-25")}
                    >
                      {focus && <circle r={r + 6} fill="none" stroke="var(--accent)" strokeWidth={2} strokeOpacity={0.5} />}
                      <circle r={r} fill={color} stroke="var(--panel)" strokeWidth={2} />
                      <text y={r + 13} textAnchor="middle" className="fill-[var(--text)] text-[11px]" style={{ fontSize: 11 / Math.max(0.6, Math.min(1.4, view.k)), fontWeight: focus || n.id === hover ? 700 : 500, paintOrder: "stroke", stroke: "var(--panel)", strokeWidth: 3 }}>
                        {n.title.length > 34 ? n.title.slice(0, 32) + "…" : n.title}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}
          {graph.nodes.length > 0 && (
            <div className="glass absolute bottom-3 right-3 flex items-center gap-0.5 rounded-full border border-line p-0.5 text-muted shadow-sm">
              <button type="button" aria-label="Riduci" onClick={() => zoomBy(1 / 1.25)} className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-hover">
                <Minus size={14} />
              </button>
              <button type="button" aria-label="Inquadra tutto" title="Inquadra tutto" onClick={fit} className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-hover">
                <Maximize2 size={13} />
              </button>
              <button type="button" aria-label="Ingrandisci" onClick={() => zoomBy(1.25)} className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-hover">
                <Plus size={14} />
              </button>
            </div>
          )}
          <div className="absolute bottom-3 left-4 text-[11.5px] text-faint">Clic su un nodo per aprire la pagina · rotellina per lo zoom · trascina per spostarti</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

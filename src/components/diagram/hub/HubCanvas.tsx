import "@xyflow/react/dist/style.css";
import {
  addEdge,
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type Connection,
  type EdgeChangeset,
  type NodeChangeset,
} from "@xyflow/react";
import clsx from "clsx";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowUpToLine,
  Copy,
  Grid3x3,
  Map as MapIcon,
  Redo2,
  Search,
  StickyNote,
  Trash2,
  Undo2,
} from "lucide-react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { newId } from "../../../core/ids";
import { Input, Select, Textarea } from "../../ui";
import { svgToDataUrl, type CanvasHandle, type CanvasProps } from "../types";
import { sceneToSvg, svgToPng } from "./exportSvg";
import { COLORS, DEVICES, SHAPES, ZONES, type DeviceKind } from "./catalog";
import { edgeTypes, nodeTypes, type HubEdge, type HubEdgeData, type HubNode } from "./nodes";
import { DEFAULT_EDGE, EMPTY_HUB, styledEdge, type HubScene } from "./templates";

const MIME = "application/x-hub-node";
type Template = { type: HubNode["type"]; data: Record<string, unknown>; w?: number; h?: number };
type Snapshot = { nodes: HubNode[]; edges: HubEdge[] };

const clean = (nodes: HubNode[]): HubNode[] =>
  nodes.map((n) => {
    const { selected: _s, dragging: _d, measured: _m, resizing: _r, ...rest } = n as HubNode & { resizing?: boolean };
    void _s;
    void _d;
    void _m;
    void _r;
    return rest as HubNode;
  });
const cleanEdges = (edges: HubEdge[]): HubEdge[] =>
  edges.map((e) => {
    const { selected: _s, ...rest } = e;
    void _s;
    return rest as HubEdge;
  });

// ------------------------------------------------------------------ tavolozza

function PaletteItem({ tpl, title, children }: { tpl: Template; title: string; children: ReactNode }) {
  return (
    <div
      draggable
      title={title}
      onDragStart={(e) => {
        e.dataTransfer.setData(MIME, JSON.stringify(tpl));
        e.dataTransfer.effectAllowed = "copy";
      }}
      className="flex cursor-grab flex-col items-center gap-1 rounded-lg p-1.5 text-center text-[10.5px] leading-tight text-muted hover:bg-hover hover:text-text active:cursor-grabbing"
    >
      {children}
    </div>
  );
}

function Palette() {
  const [q, setQ] = useState("");
  const groups = ["Sicurezza", "Rete", "Server e cloud", "Utenti e dispositivi"] as const;
  const match = (s: string) => !q || s.toLowerCase().includes(q.toLowerCase());
  return (
    <aside className="flex w-[212px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="relative p-2.5">
        <Search size={13} className="absolute left-5 top-5 text-faint" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca forme" className="h-8 pl-7" />
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {groups.map((g) => {
          const items = (Object.entries(DEVICES) as [DeviceKind, (typeof DEVICES)[DeviceKind]][]).filter(([, d]) => d.group === g && match(d.label));
          if (!items.length) return null;
          return (
            <section key={g} className="mb-2">
              <div className="px-1.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-faint">{g}</div>
              <div className="grid grid-cols-3 gap-0.5">
                {items.map(([kind, d]) => (
                  <PaletteItem key={kind} title={`Trascina: ${d.label}`} tpl={{ type: "device", data: { kind, label: d.label } }}>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border" style={{ color: d.color, background: `color-mix(in srgb, ${d.color} 12%, var(--panel))`, borderColor: `color-mix(in srgb, ${d.color} 30%, var(--panel))` }}>
                      <d.icon size={18} strokeWidth={1.8} />
                    </span>
                    {d.label}
                  </PaletteItem>
                ))}
              </div>
            </section>
          );
        })}
        {SHAPES.some((s) => match(s.label)) && (
          <section className="mb-2">
            <div className="px-1.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Flusso e forme</div>
            <div className="grid grid-cols-3 gap-0.5">
              {SHAPES.filter((s) => match(s.label)).map((s) => (
                <PaletteItem key={s.kind} title={`Trascina: ${s.label}`} tpl={{ type: "shape", data: { shape: s.kind, label: s.kind === "text" ? "Testo" : s.label }, w: s.w, h: s.h }}>
                  <svg viewBox="0 0 40 26" className="h-7 w-10 text-accent">
                    {s.kind === "diamond" && <polygon points="20,1 39,13 20,25 1,13" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />}
                    {s.kind === "ellipse" && <ellipse cx="20" cy="13" rx="18" ry="11" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />}
                    {s.kind === "parallelogram" && <polygon points="7,2 39,2 33,24 1,24" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />}
                    {s.kind === "document" && <path d="M2,2 H38 V20 C28,15 20,27 12,22 C8,20 4,21 2,23 Z" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />}
                    {s.kind === "cylinder" && (
                      <>
                        <path d="M8,5 C8,0 32,0 32,5 V21 C32,26 8,26 8,21 Z" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />
                        <path d="M8,5 C8,10 32,10 32,5" fill="none" stroke="currentColor" strokeWidth={1.3} />
                      </>
                    )}
                    {["rect", "rounded", "pill"].includes(s.kind) && (
                      <rect x="2" y="4" width="36" height="18" rx={s.kind === "rect" ? 1 : s.kind === "pill" ? 9 : 4} fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />
                    )}
                    {s.kind === "text" && (
                      <text x="20" y="18" textAnchor="middle" fontSize="14" fontWeight="600" fill="currentColor">
                        Aa
                      </text>
                    )}
                  </svg>
                  {s.label}
                </PaletteItem>
              ))}
            </div>
          </section>
        )}
        {ZONES.some((z) => match(z.label)) && (
          <section className="mb-2">
            <div className="px-1.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Zone</div>
            <div className="flex flex-col gap-1 px-1">
              {ZONES.filter((z) => match(z.label)).map((z) => (
                <div
                  key={z.label}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData(MIME, JSON.stringify({ type: "zone", data: { label: z.label, color: z.color }, w: 320, h: 220 }))}
                  className="cursor-grab rounded-lg border border-dashed px-2.5 py-1.5 text-[11.5px] font-medium hover:brightness-95"
                  style={{ borderColor: z.color, color: z.color, background: `color-mix(in srgb, ${z.color} 7%, transparent)` }}
                >
                  {z.label}
                </div>
              ))}
            </div>
          </section>
        )}
        {match("nota") && (
          <section>
            <div className="px-1.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Annotazioni</div>
            <div className="grid grid-cols-3 gap-0.5">
              <PaletteItem title="Trascina: nota" tpl={{ type: "note", data: { label: "Nota" }, w: 160, h: 90 }}>
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                  <StickyNote size={17} />
                </span>
                Nota
              </PaletteItem>
            </div>
          </section>
        )}
      </div>
      <div className="border-t border-line px-3 py-2 text-[10.5px] leading-snug text-faint">Trascina sul foglio · collega dai punti sui bordi · trascina col tasto destro per spostare la vista</div>
    </aside>
  );
}

// ------------------------------------------------------------------ proprietà

function Swatches({ value, onChange }: { value?: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {COLORS.map((c) => (
        <button key={c} type="button" title={c} aria-label={`Colore ${c}`} onClick={() => onChange(c)} className={clsx("h-5 w-5 rounded-full transition-transform hover:scale-110", value === c && "ring-2 ring-offset-2 ring-offset-[var(--panel)]")} style={{ background: c, ["--tw-ring-color" as string]: c }} />
      ))}
    </div>
  );
}

function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10.5px] font-semibold uppercase tracking-wide text-muted">{label}</span>
      {children}
    </div>
  );
}

function IconBtn({ title, onClick, children, danger }: { title: string; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick} className={clsx("flex h-8 w-8 items-center justify-center rounded-md border border-line bg-panel text-muted hover:bg-hover hover:text-text", danger && "hover:text-danger")}>
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ editor

interface Api {
  nodes: HubNode[];
  edges: HubEdge[];
  updateNodeData(id: string, patch: Record<string, unknown>): void;
  updateEdgeData(id: string, patch: Partial<HubEdgeData>): void;
  remove(): void;
  duplicate(): void;
  align(mode: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom"): void;
  order(id: string, front: boolean): void;
  labelRef: React.RefObject<HTMLTextAreaElement | null>;
}

function Properties({ api }: { api: Api }) {
  const selNodes = api.nodes.filter((n) => n.selected);
  const selEdges = api.edges.filter((e) => e.selected);
  if (selNodes.length + selEdges.length === 0) return null;
  const node = selNodes.length === 1 && selEdges.length === 0 ? selNodes[0] : undefined;
  const edge = selEdges.length === 1 && selNodes.length === 0 ? selEdges[0] : undefined;
  return (
    <aside className="flex w-[250px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-line bg-panel p-4">
      {node && (
        <>
          <div className="text-[13px] font-semibold">{node.type === "device" ? "Dispositivo" : node.type === "zone" ? "Zona" : node.type === "note" ? "Nota" : "Forma"}</div>
          <Prop label="Etichetta">
            <Textarea ref={api.labelRef} rows={2} value={String(node.data.label ?? "")} onChange={(e) => api.updateNodeData(node.id, { label: e.target.value })} className="text-[13px]" />
          </Prop>
          {node.type === "device" && (
            <>
              <Prop label="Dettagli (IP, modello, VLAN…)">
                <Textarea rows={2} value={node.data.sub ?? ""} onChange={(e) => api.updateNodeData(node.id, { sub: e.target.value || undefined })} className="font-mono text-[12px]" placeholder="es. 10.0.0.1" />
              </Prop>
              <Prop label="Tipo">
                <Select value={node.data.kind} onChange={(e) => api.updateNodeData(node.id, { kind: e.target.value, color: undefined })}>
                  {(Object.entries(DEVICES) as [DeviceKind, (typeof DEVICES)[DeviceKind]][]).map(([k, d]) => (
                    <option key={k} value={k}>
                      {d.label}
                    </option>
                  ))}
                </Select>
              </Prop>
            </>
          )}
          {node.type === "shape" && (
            <Prop label="Forma">
              <Select value={node.data.shape} onChange={(e) => api.updateNodeData(node.id, { shape: e.target.value })}>
                {SHAPES.map((s) => (
                  <option key={s.kind} value={s.kind}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </Prop>
          )}
          {node.type !== "note" && (
            <Prop label="Colore">
              <Swatches value={node.type === "device" ? node.data.color ?? DEVICES[node.data.kind]?.color : (node.data as { color?: string }).color} onChange={(color) => api.updateNodeData(node.id, { color })} />
            </Prop>
          )}
          <div className="flex gap-1.5">
            <IconBtn title="Porta in primo piano" onClick={() => api.order(node.id, true)}>
              <ArrowUpToLine size={15} />
            </IconBtn>
            <IconBtn title="Porta sullo sfondo" onClick={() => api.order(node.id, false)}>
              <ArrowDownToLine size={15} />
            </IconBtn>
            <IconBtn title="Duplica (Ctrl+D)" onClick={api.duplicate}>
              <Copy size={15} />
            </IconBtn>
            <IconBtn title="Elimina (Canc)" onClick={api.remove} danger>
              <Trash2 size={15} />
            </IconBtn>
          </div>
        </>
      )}
      {edge && (
        <>
          <div className="text-[13px] font-semibold">Collegamento</div>
          <Prop label="Etichetta">
            <Textarea ref={api.labelRef} rows={1} value={edge.data?.label ?? ""} onChange={(e) => api.updateEdgeData(edge.id, { label: e.target.value || undefined })} placeholder="es. VLAN 10, HTTPS 443" className="text-[13px]" />
          </Prop>
          <Prop label="Percorso">
            <div className="grid grid-cols-4 overflow-hidden rounded-md border border-line text-[11.5px]">
              {(
                [
                  ["smooth", "Curvo"],
                  ["step", "Angoli"],
                  ["straight", "Dritto"],
                  ["bezier", "Libero"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} type="button" onClick={() => api.updateEdgeData(edge.id, { path: k })} className={clsx("py-1.5", edge.data?.path === k ? "bg-accent text-white" : "hover:bg-hover")}>
                  {l}
                </button>
              ))}
            </div>
          </Prop>
          <Prop label="Frecce">
            <div className="grid grid-cols-3 overflow-hidden rounded-md border border-line text-[11.5px]">
              {(
                [
                  ["none", "Nessuna"],
                  ["end", "→"],
                  ["both", "↔"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} type="button" onClick={() => api.updateEdgeData(edge.id, { arrow: k })} className={clsx("py-1.5", edge.data?.arrow === k ? "bg-accent text-white" : "hover:bg-hover")}>
                  {l}
                </button>
              ))}
            </div>
          </Prop>
          <div className="flex flex-col gap-1.5 text-[12.5px]">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={!!edge.data?.dashed} onChange={(e) => api.updateEdgeData(edge.id, { dashed: e.target.checked })} className="accent-[var(--accent)]" /> Tratteggiato
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={!!edge.data?.animated} onChange={(e) => api.updateEdgeData(edge.id, { animated: e.target.checked })} className="accent-[var(--accent)]" /> Flusso animato
            </label>
          </div>
          <Prop label="Spessore">
            <input type="range" min={1} max={5} step={0.5} value={edge.data?.width ?? 1.75} onChange={(e) => api.updateEdgeData(edge.id, { width: Number(e.target.value) })} className="accent-[var(--accent)]" />
          </Prop>
          <Prop label="Colore">
            <Swatches value={edge.data?.color} onChange={(color) => api.updateEdgeData(edge.id, { color })} />
          </Prop>
          <div className="flex gap-1.5">
            <IconBtn title="Elimina (Canc)" onClick={api.remove} danger>
              <Trash2 size={15} />
            </IconBtn>
          </div>
        </>
      )}
      {!node && !edge && (
        <>
          <div className="text-[13px] font-semibold">{selNodes.length + selEdges.length} elementi selezionati</div>
          {selNodes.length > 1 && (
            <Prop label="Allinea">
              <div className="grid grid-cols-6 gap-1">
                <IconBtn title="Allinea a sinistra" onClick={() => api.align("left")}>
                  <AlignStartVertical size={15} />
                </IconBtn>
                <IconBtn title="Centra in orizzontale" onClick={() => api.align("hcenter")}>
                  <AlignCenterVertical size={15} />
                </IconBtn>
                <IconBtn title="Allinea a destra" onClick={() => api.align("right")}>
                  <AlignEndVertical size={15} />
                </IconBtn>
                <IconBtn title="Allinea in alto" onClick={() => api.align("top")}>
                  <AlignStartHorizontal size={15} />
                </IconBtn>
                <IconBtn title="Centra in verticale" onClick={() => api.align("vcenter")}>
                  <AlignCenterHorizontal size={15} />
                </IconBtn>
                <IconBtn title="Allinea in basso" onClick={() => api.align("bottom")}>
                  <AlignEndHorizontal size={15} />
                </IconBtn>
              </div>
            </Prop>
          )}
          <div className="flex gap-1.5">
            <IconBtn title="Duplica (Ctrl+D)" onClick={api.duplicate}>
              <Copy size={15} />
            </IconBtn>
            <IconBtn title="Elimina (Canc)" onClick={api.remove} danger>
              <Trash2 size={15} />
            </IconBtn>
          </div>
        </>
      )}
    </aside>
  );
}

const HubEditor = forwardRef<CanvasHandle, CanvasProps>(function HubEditor({ diagram, dark, onChange, onReady }, ref) {
  const initial = useMemo(() => {
    const s = (diagram.scene ?? EMPTY_HUB) as HubScene;
    return { nodes: (s.nodes ?? []) as HubNode[], edges: ((s.edges ?? []) as HubEdge[]).map(styledEdge) };
  }, [diagram.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [nodes, setNodes] = useState<HubNode[]>(initial.nodes);
  const [edges, setEdges] = useState<HubEdge[]>(initial.edges);
  const [snap, setSnap] = useState(true);
  const [minimap, setMinimap] = useState(false);
  const rf = useReactFlow<HubNode, HubEdge>();
  const wrapper = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLTextAreaElement>(null);
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const clipboard = useRef<Snapshot | null>(null);
  const lastSaved = useRef(JSON.stringify({ n: clean(initial.nodes), e: cleanEdges(initial.edges) }));
  const zoneDrag = useRef<{ zoneId: string; start: { x: number; y: number }; children: Map<string, { x: number; y: number }> } | null>(null);
  const cb = useRef({ onChange, onReady });
  cb.current = { onChange, onReady };
  const state = useRef({ nodes, edges });
  state.current = { nodes, edges };

  // salvataggio (la pagina raggruppa i salvataggi)
  useEffect(() => {
    const t = setTimeout(() => {
      const s = JSON.stringify({ n: clean(nodes), e: cleanEdges(edges) });
      if (s === lastSaved.current) return;
      lastSaved.current = s;
      const scene: HubScene = { type: "personalhub-diagram", version: 1, nodes: clean(nodes), edges: cleanEdges(edges) };
      cb.current.onChange({ scene });
    }, 250);
    return () => clearTimeout(t);
  }, [nodes, edges]);

  const record = useCallback(() => {
    past.current.push({ nodes: clean(state.current.nodes), edges: cleanEdges(state.current.edges) });
    if (past.current.length > 100) past.current.shift();
    future.current = [];
  }, []);
  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push({ nodes: clean(state.current.nodes), edges: cleanEdges(state.current.edges) });
    setNodes(prev.nodes);
    setEdges(prev.edges);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push({ nodes: clean(state.current.nodes), edges: cleanEdges(state.current.edges) });
    setNodes(next.nodes);
    setEdges(next.edges);
  };

  // modifiche ai dati: un punto della cronologia per raffica di digitazione
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordTyping = () => {
    if (!typing.current) record();
    if (typing.current) clearTimeout(typing.current);
    typing.current = setTimeout(() => (typing.current = null), 800);
  };

  const api: Api = {
    nodes,
    edges,
    labelRef,
    updateNodeData: (id, patch) => {
      recordTyping();
      setNodes((ns) => ns.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, ...patch } } as HubNode) : n)));
    },
    updateEdgeData: (id, patch) => {
      recordTyping();
      setEdges((es) => es.map((e) => (e.id === id ? styledEdge({ ...e, data: { ...DEFAULT_EDGE, ...e.data, ...patch } }) : e)));
    },
    remove: () => {
      record();
      const ids = new Set(state.current.nodes.filter((n) => n.selected).map((n) => n.id));
      setNodes((ns) => ns.filter((n) => !n.selected));
      setEdges((es) => es.filter((e) => !e.selected && !ids.has(e.source) && !ids.has(e.target)));
    },
    duplicate: () => paste(true),
    align: (mode) => {
      record();
      const sel = state.current.nodes.filter((n) => n.selected);
      const size = (n: HubNode) => ({ w: n.measured?.width ?? n.width ?? 0, h: n.measured?.height ?? n.height ?? 0 });
      const minX = Math.min(...sel.map((n) => n.position.x));
      const maxX = Math.max(...sel.map((n) => n.position.x + size(n).w));
      const minY = Math.min(...sel.map((n) => n.position.y));
      const maxY = Math.max(...sel.map((n) => n.position.y + size(n).h));
      setNodes((ns) =>
        ns.map((n) => {
          if (!n.selected) return n;
          const { w, h } = size(n);
          const p = { ...n.position };
          if (mode === "left") p.x = minX;
          if (mode === "right") p.x = maxX - w;
          if (mode === "hcenter") p.x = (minX + maxX) / 2 - w / 2;
          if (mode === "top") p.y = minY;
          if (mode === "bottom") p.y = maxY - h;
          if (mode === "vcenter") p.y = (minY + maxY) / 2 - h / 2;
          return { ...n, position: p };
        }),
      );
    },
    order: (id, front) => {
      record();
      setNodes((ns) => {
        const n = ns.find((x) => x.id === id);
        if (!n) return ns;
        const rest = ns.filter((x) => x.id !== id);
        const z = n.type === "zone" ? (front ? 0 : -1) : front ? 2 : 1;
        return front ? [...rest, { ...n, zIndex: z }] : [{ ...n, zIndex: z }, ...rest];
      });
    },
  };

  const copy = () => {
    const sel = state.current.nodes.filter((n) => n.selected);
    const ids = new Set(sel.map((n) => n.id));
    clipboard.current = { nodes: clean(sel), edges: cleanEdges(state.current.edges.filter((e) => ids.has(e.source) && ids.has(e.target))) };
  };
  const paste = (duplicate = false) => {
    if (duplicate) copy();
    const clip = clipboard.current;
    if (!clip || !clip.nodes.length) return;
    record();
    const map = new Map<string, string>();
    const newNodes = clip.nodes.map((n) => {
      const id = newId();
      map.set(n.id, id);
      return { ...n, id, selected: true, position: { x: n.position.x + 40, y: n.position.y + 40 } } as HubNode;
    });
    const newEdges = clip.edges.map((e) => ({ ...e, id: newId(), source: map.get(e.source)!, target: map.get(e.target)!, selected: false }));
    clipboard.current = { nodes: clean(newNodes), edges: newEdges };
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), ...newNodes]);
    setEdges((es) => [...es, ...newEdges]);
  };

  const onNodesChange = useCallback(
    (changes: NodeChangeset<HubNode>) => {
      const list = changes.toArray();
      if (list.some((c) => c.type === "remove")) record();
      setNodes((ns) => changes.applyTo(ns));
    },
    [record],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<HubEdge>) => {
      if (changes.toArray().some((c) => c.type === "remove")) record();
      setEdges((es) => changes.applyTo(es));
    },
    [record],
  );
  const onConnect = useCallback(
    (c: Connection) => {
      record();
      setEdges((es) => addEdge(styledEdge({ ...c, id: newId(), type: "hub", data: { ...DEFAULT_EDGE } } as HubEdge), es));
    },
    [record],
  );

  const onDrop = (e: DragEvent) => {
    const raw = e.dataTransfer.getData(MIME);
    if (!raw) return;
    e.preventDefault();
    const tpl = JSON.parse(raw) as Template;
    const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const w = tpl.w ?? 124;
    const h = tpl.h ?? 90;
    const pos = { x: Math.round((p.x - w / 2) / 10) * 10, y: Math.round((p.y - (tpl.type === "device" ? 29 : h / 2)) / 10) * 10 };
    record();
    const node = { id: newId(), type: tpl.type, position: pos, data: tpl.data, selected: true, ...(tpl.type !== "device" ? { width: w, height: h } : {}), ...(tpl.type === "zone" ? { zIndex: -1 } : {}) } as HubNode;
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), node]);
  };

  /** Esportazione vettoriale generata dai dati (non dallo schermo): stessa resa su ogni sistema. */
  const exportScene = () => sceneToSvg(rf.getNodes(), rf.getEdges(), diagram.title);

  useImperativeHandle(ref, () => ({
    png: async () => {
      const { svg, width, height } = exportScene();
      return svgToPng(svg, width, height, 2);
    },
    svg: async () => svgToDataUrl(exportScene().svg),
    native: async () => ({
      content: JSON.stringify({ type: "personalhub-diagram", version: 1, title: diagram.title, nodes: clean(state.current.nodes), edges: cleanEdges(state.current.edges) }, null, 2),
      ext: "json",
      label: "Diagramma Personal Hub",
    }),
  }));

  return (
    <div
      className="flex min-h-0 flex-1"
      onKeyDown={(e) => {
        const t = e.target as HTMLElement;
        if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable) return;
        const k = e.key.toLowerCase();
        if (e.ctrlKey && k === "z" && !e.shiftKey) (e.preventDefault(), undo());
        else if (e.ctrlKey && (k === "y" || (k === "z" && e.shiftKey))) (e.preventDefault(), redo());
        else if (e.ctrlKey && k === "c") copy();
        else if (e.ctrlKey && k === "v") (e.preventDefault(), paste());
        else if (e.ctrlKey && k === "d") (e.preventDefault(), paste(true));
        else if (e.ctrlKey && k === "a") {
          e.preventDefault();
          setNodes((ns) => ns.map((n) => ({ ...n, selected: true })));
          setEdges((es) => es.map((x) => ({ ...x, selected: true })));
        }
      }}
    >
      <Palette />
      <div
        ref={wrapper}
        tabIndex={-1}
        /* il foglio prende il focus al clic: le scorciatoie (Ctrl+Z, Canc…) funzionano anche dopo aver modificato un'etichetta */
        onMouseDown={(e) => {
          const t = e.target as HTMLElement;
          if (!t.closest("input,textarea,select,button,[contenteditable=true]")) wrapper.current?.focus({ preventScroll: true });
        }}
        className={clsx("hub-flow relative min-w-0 flex-1 outline-none", dark && "dark-flow")}
        onDragOver={(e) => e.dataTransfer.types.includes(MIME) && (e.preventDefault(), (e.dataTransfer.dropEffect = "copy"))} onDrop={onDrop}>
        <ReactFlow<HubNode, HubEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onInit={() => cb.current.onReady()}
          connectionMode={ConnectionMode.Loose}
          connectionLineStyle={{ stroke: "var(--accent)", strokeWidth: 1.75 }}
          snapToGrid={snap}
          snapGrid={[10, 10]}
          selectionOnDrag
          selectionMode={SelectionMode.Partial}
          panOnDrag={[1, 2]}
          panActivationKeyCode="Space"
          deleteKeyCode={["Delete", "Backspace"]}
          multiSelectionKeyCode={["Shift", "Control"]}
          fitView
          fitViewOptions={{ padding: 0.28, maxZoom: 1.2 }}
          minZoom={0.15}
          maxZoom={3}
          onNodeDragStart={(_, node) => {
            record();
            if (node.type === "zone") {
              const w = node.measured?.width ?? node.width ?? 0;
              const h = node.measured?.height ?? node.height ?? 0;
              const inside = new Map<string, { x: number; y: number }>();
              for (const n of state.current.nodes) {
                if (n.id === node.id || n.selected) continue;
                const cx = n.position.x + (n.measured?.width ?? n.width ?? 0) / 2;
                const cy = n.position.y + (n.measured?.height ?? n.height ?? 0) / 2;
                if (cx > node.position.x && cx < node.position.x + w && cy > node.position.y && cy < node.position.y + h) inside.set(n.id, { ...n.position });
              }
              zoneDrag.current = { zoneId: node.id, start: { ...node.position }, children: inside };
            }
          }}
          onNodeDrag={(_, node) => {
            const z = zoneDrag.current;
            if (!z || z.zoneId !== node.id || !z.children.size) return;
            const dx = node.position.x - z.start.x;
            const dy = node.position.y - z.start.y;
            setNodes((ns) => ns.map((n) => (z.children.has(n.id) ? { ...n, position: { x: z.children.get(n.id)!.x + dx, y: z.children.get(n.id)!.y + dy } } : n)));
          }}
          onNodeDragStop={() => (zoneDrag.current = null)}
          onNodeDoubleClick={() => setTimeout(() => labelRef.current?.select(), 0)}
          onEdgeDoubleClick={() => setTimeout(() => labelRef.current?.focus(), 0)}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color={dark ? "#3a3a42" : "#d4d4d8"} />
          <Controls showInteractive={false} position="bottom-left" />
          {minimap && <MiniMap pannable zoomable position="bottom-right" nodeStrokeWidth={2} maskColor={dark ? "rgba(0,0,0,.5)" : "rgba(240,240,243,.7)"} />}
          <Panel position="top-left">
            <div className="flex items-center gap-0.5 rounded-xl border border-line bg-panel p-1 shadow-sm">
              <button type="button" title="Annulla (Ctrl+Z)" aria-label="Annulla" onClick={undo} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-text">
                <Undo2 size={16} />
              </button>
              <button type="button" title="Ripeti (Ctrl+Y)" aria-label="Ripeti" onClick={redo} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-text">
                <Redo2 size={16} />
              </button>
              <span className="mx-1 h-5 w-px bg-line" />
              <button type="button" title="Aggancia alla griglia" aria-pressed={snap} onClick={() => setSnap(!snap)} className={clsx("flex h-8 w-8 items-center justify-center rounded-lg hover:bg-hover", snap ? "text-accent" : "text-muted")}>
                <Grid3x3 size={16} />
              </button>
              <button type="button" title="Minimappa" aria-pressed={minimap} onClick={() => setMinimap(!minimap)} className={clsx("flex h-8 w-8 items-center justify-center rounded-lg hover:bg-hover", minimap ? "text-accent" : "text-muted")}>
                <MapIcon size={16} />
              </button>
            </div>
          </Panel>
          {nodes.length === 0 && (
            <Panel position="top-center">
              <div className="mt-24 rounded-xl border border-dashed border-line bg-panel/90 px-6 py-4 text-center text-[13px] text-muted">Trascina qui firewall, switch, server o forme dalla colonna a sinistra</div>
            </Panel>
          )}
        </ReactFlow>
      </div>
      <Properties api={api} />
    </div>
  );
});

/** Editor su misura (React Flow): dispositivi di rete, forme di flusso, zone e collegamenti. */
export const HubCanvas = forwardRef<CanvasHandle, CanvasProps>(function HubCanvas(props, ref) {
  return (
    <ReactFlowProvider>
      <HubEditor ref={ref} {...props} />
    </ReactFlowProvider>
  );
});

import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, Handle, NodeResizer, Position, useInternalNode, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import clsx from "clsx";
import { createContext, memo, useContext, useMemo } from "react";
import { alongPath, edgeRoute } from "./geometry";
import { Link2, Server } from "lucide-react";
import { deviceDef, ICON_CHOICES, type ShapeKind } from "./catalog";

/** kind = chiave del catalogo, oppure "custom" con immagine importata o icona della raccolta. */
export type DeviceData = {
  kind: string;
  label: string;
  sub?: string;
  color?: string;
  image?: string;
  icon?: string;
  /** collegato all'inventario: etichetta e dettagli si aggiornano da soli, finché non li modifichi */
  deviceId?: string;
  /** etichetta / dettagli scritti a mano: non seguono più l'inventario */
  labelCustom?: boolean;
  subCustom?: boolean;
};

export const deviceColor = (d: DeviceData) => d.color ?? deviceDef(d.kind)?.color ?? "#64748b";
export const deviceIcon = (d: DeviceData) => deviceDef(d.kind)?.icon ?? (d.icon ? ICON_CHOICES[d.icon] : undefined) ?? Server;
export type ShapeData = { shape: ShapeKind; label: string; color?: string };
export type ZoneData = { label: string; color: string };
export type NoteData = { label: string };
/** Firewall (o altro apparato) con contesti virtuali al suo interno: i VDOM sono nodi figli. */
export type ChassisData = DeviceData & { vdomLabel?: string };
export type VdomData = { label: string; sub?: string; color?: string };
export type PointData = Record<string, never>;
export type LinkType = "ethernet" | "fiber" | "trunk" | "vpn" | "wireless" | "ha" | "vlink" | "flow" | "custom";
export type HubEdgeData = {
  label?: string;
  path: "smooth" | "step" | "straight" | "bezier";
  arrow: "none" | "end" | "both";
  dashed?: boolean;
  color?: string;
  animated?: boolean;
  width?: number;
  /** punti intermedi (coordinate del foglio) */
  points?: { x: number; y: number }[];
  /** agganciato al bordo del nodo invece che a un punto fisso */
  floating?: boolean;
  /** etichette alle estremità (es. porte port1 / Gi1/0/1) */
  sourceLabel?: string;
  targetLabel?: string;
  linkType?: LinkType;
};

export type DeviceNode = Node<DeviceData, "device">;
export type ShapeNode = Node<ShapeData, "shape">;
export type ZoneNode = Node<ZoneData, "zone">;
export type NoteNode = Node<NoteData, "note">;
export type ChassisNode = Node<ChassisData, "chassis">;
export type VdomNode = Node<VdomData, "vdom">;
export type PointNode = Node<PointData, "point">;
export type HubNode = DeviceNode | ShapeNode | ZoneNode | NoteNode | ChassisNode | VdomNode | PointNode;
export type HubEdge = Edge<HubEdgeData, "hub">;

const tint = (c: string, pct: number) => `color-mix(in srgb, ${c} ${pct}%, var(--panel))`;

/** Punti di connessione sui quattro lati (connessioni libere: ogni punto è sorgente e destinazione). */
function Handles({ bottom = true }: { bottom?: boolean }) {
  return (
    <>
      <Handle type="source" position={Position.Top} id="t" className="hub-handle" />
      <Handle type="source" position={Position.Right} id="r" className="hub-handle" />
      {bottom && <Handle type="source" position={Position.Bottom} id="b" className="hub-handle" />}
      <Handle type="source" position={Position.Left} id="l" className="hub-handle" />
    </>
  );
}

export const DeviceNodeView = memo(function DeviceNodeView({ data, selected }: NodeProps<DeviceNode>) {
  const color = deviceColor(data);
  const Icon = deviceIcon(data);
  return (
    <div className="relative flex w-[124px] flex-col items-center gap-1.5 pb-1">
      <div
        className={clsx("relative flex h-[58px] w-[58px] items-center justify-center rounded-2xl border shadow-[0_1px_2px_rgba(0,0,0,.06),0_4px_12px_-4px_rgba(0,0,0,.12)] transition-shadow", selected && "ring-2 ring-offset-2 ring-offset-[var(--panel)]")}
        style={{ background: data.image ? "#ffffff" : `linear-gradient(160deg, ${tint(color, 16)}, ${tint(color, 7)})`, borderColor: tint(color, 38), color, ["--tw-ring-color" as string]: color }}
      >
        {data.image ? <img src={data.image} alt="" draggable={false} className="pointer-events-none h-[42px] w-[42px] object-contain" /> : <Icon size={27} strokeWidth={1.7} />}
        {data.deviceId && (
          <span title="Collegato all'inventario dispositivi" className="absolute -right-1.5 -top-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-full border border-line bg-panel text-accent shadow-sm">
            <Link2 size={10} strokeWidth={2.4} />
          </span>
        )}
        <Handles bottom={false} />
      </div>
      <div className="hub-halo max-w-[124px] text-center text-[12px] font-semibold leading-tight text-text">{data.label}</div>
      {data.sub && <div className="hub-halo -mt-1 max-w-[124px] whitespace-pre-line text-center font-mono text-[10.5px] leading-tight text-muted">{data.sub}</div>}
      {/* il punto inferiore sta sotto le etichette: le linee non attraversano il testo */}
      <Handle type="source" position={Position.Bottom} id="b" className="hub-handle" />
    </div>
  );
});

function ShapeSvg({ shape, color }: { shape: ShapeKind; color: string }) {
  const fill = tint(color, 12);
  const stroke = tint(color, 70);
  const common = { fill, stroke, strokeWidth: 1.5, vectorEffect: "non-scaling-stroke" as const };
  switch (shape) {
    case "diamond":
      return <polygon points="50,1 99,50 50,99 1,50" {...common} />;
    case "ellipse":
      return <ellipse cx="50" cy="50" rx="49" ry="49" {...common} />;
    case "parallelogram":
      return <polygon points="14,1 99,1 86,99 1,99" {...common} />;
    case "document":
      return <path d="M1,1 H99 V84 C75,72 60,104 40,94 C25,86 12,90 1,96 Z" {...common} />;
    case "cylinder":
      return (
        <>
          <path d="M1,12 C1,-3 99,-3 99,12 V88 C99,103 1,103 1,88 Z" {...common} />
          <path d="M1,12 C1,27 99,27 99,12" fill="none" stroke={stroke} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        </>
      );
    default:
      return null;
  }
}

export const ShapeNodeView = memo(function ShapeNodeView({ data, selected }: NodeProps<ShapeNode>) {
  const color = data.color ?? "#6366f1";
  const svgShape = ["diamond", "ellipse", "parallelogram", "document", "cylinder"].includes(data.shape);
  return (
    <div className="relative flex h-full w-full items-center justify-center">
      <NodeResizer isVisible={selected} minWidth={60} minHeight={30} lineClassName="hub-resize-line" handleClassName="hub-resize-handle" />
      {svgShape ? (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible drop-shadow-sm">
          <ShapeSvg shape={data.shape} color={color} />
        </svg>
      ) : (
        data.shape !== "text" && (
          <div
            className={clsx("absolute inset-0 border-[1.5px] shadow-sm", data.shape === "rounded" && "rounded-xl", data.shape === "pill" && "rounded-full", data.shape === "rect" && "rounded-[3px]")}
            style={{ background: tint(color, 12), borderColor: tint(color, 70) }}
          />
        )
      )}
      <div className={clsx("relative z-[1] whitespace-pre-line px-3 text-center leading-snug text-text", data.shape === "text" ? "text-[14px] font-medium" : "text-[12.5px] font-medium", data.shape === "cylinder" && "pt-3")}>{data.label}</div>
      <Handles />
    </div>
  );
});

export const ZoneNodeView = memo(function ZoneNodeView({ data, selected }: NodeProps<ZoneNode>) {
  return (
    <div className="h-full w-full rounded-2xl border-[1.5px] border-dashed" style={{ background: `color-mix(in srgb, ${data.color} 6%, transparent)`, borderColor: `color-mix(in srgb, ${data.color} 55%, transparent)` }}>
      <NodeResizer isVisible={selected} minWidth={120} minHeight={80} lineClassName="hub-resize-line" handleClassName="hub-resize-handle" />
      <div className="absolute left-3 top-0 -translate-y-1/2 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white shadow-sm" style={{ background: data.color }}>
        {data.label}
      </div>
    </div>
  );
});

export const NoteNodeView = memo(function NoteNodeView({ data, selected }: NodeProps<NoteNode>) {
  return (
    <div className="h-full w-full rounded-lg border border-amber-300/70 bg-amber-100 p-3 text-[12.5px] leading-snug text-amber-950 shadow-[0_6px_16px_-8px_rgba(0,0,0,.35)] dark:border-amber-500/40 dark:bg-amber-900/50 dark:text-amber-100">
      <NodeResizer isVisible={selected} minWidth={100} minHeight={50} lineClassName="hub-resize-line" handleClassName="hub-resize-handle" />
      <div className="whitespace-pre-line">{data.label}</div>
      <Handles />
    </div>
  );
});

/** Operazioni dell'editor usate dai collegamenti (punti intermedi trascinabili). */
export const EditorCtx = createContext<{ record: () => void; setEdgePoints: (id: string, points: { x: number; y: number }[] | undefined) => void; readOnly?: boolean } | null>(null);

export const ChassisNodeView = memo(function ChassisNodeView({ data, selected }: NodeProps<ChassisNode>) {
  const color = deviceColor(data);
  const Icon = deviceIcon(data);
  return (
    <div className="hub-chassis relative h-full w-full select-none rounded-[18px] border-[1.5px] shadow-[0_2px_4px_rgba(0,0,0,.05),0_12px_30px_-18px_rgba(0,0,0,.35)]" style={{ background: `linear-gradient(180deg, ${tint(color, 9)}, ${tint(color, 3)})`, borderColor: tint(color, 45) }}>
      <NodeResizer isVisible={selected} minWidth={240} minHeight={160} lineClassName="hub-resize-line" handleClassName="hub-resize-handle" />
      <div className="flex h-[46px] items-center gap-2.5 border-b px-3" style={{ borderColor: tint(color, 28) }}>
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border" style={{ background: tint(color, 16), borderColor: tint(color, 38), color }}>
          {data.image ? <img src={data.image} alt="" draggable={false} className="h-6 w-6 object-contain" /> : <Icon size={17} strokeWidth={1.8} />}
          {data.deviceId && (
            <span className="absolute -right-1.5 -top-1.5 flex h-[15px] w-[15px] items-center justify-center rounded-full border border-line bg-panel text-accent">
              <Link2 size={8} strokeWidth={2.6} />
            </span>
          )}
        </span>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[12.5px] font-semibold text-text">{data.label}</div>
          {data.sub && <div className="truncate font-mono text-[10.5px] text-muted">{data.sub.replace(/\n/g, " · ")}</div>}
        </div>
        <span className="ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide" style={{ background: tint(color, 18), color }}>
          {data.vdomLabel ?? "VDOM"}
        </span>
      </div>
      <Handles />
    </div>
  );
});

export const VdomNodeView = memo(function VdomNodeView({ data, selected }: NodeProps<VdomNode>) {
  const color = data.color ?? "#6366f1";
  return (
    <div className="relative flex h-full w-full select-none flex-col rounded-xl border-[1.5px] bg-panel shadow-sm" style={{ borderColor: tint(color, 55) }}>
      <NodeResizer isVisible={selected} minWidth={110} minHeight={60} lineClassName="hub-resize-line" handleClassName="hub-resize-handle" />
      <div className="flex items-center gap-1.5 rounded-t-[10px] px-2.5 py-1.5" style={{ background: tint(color, 14) }}>
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
        <span className="truncate text-[12px] font-semibold text-text">{data.label}</span>
      </div>
      {data.sub && <div className="whitespace-pre-line px-2.5 py-1.5 font-mono text-[10.5px] leading-snug text-muted">{data.sub}</div>}
      <Handles />
    </div>
  );
});

/** Punto libero: estremità di un collegamento non attaccata a nessun oggetto. */
export const PointNodeView = memo(function PointNodeView({ selected }: NodeProps<PointNode>) {
  return (
    <div className={clsx("hub-point relative h-3 w-3 rounded-full border-2 bg-panel", selected ? "border-accent" : "border-[var(--faint)]")}>
      <Handle type="source" position={Position.Right} id="c" className="hub-point-handle" />
    </div>
  );
});

function useAbsNode(id: string): HubNode | undefined {
  const n = useInternalNode<HubNode>(id);
  return useMemo(() => (n ? ({ ...n.internals.userNode, position: n.internals.positionAbsolute, measured: n.measured, parentId: undefined } as HubNode) : undefined), [n]);
}

export const HubEdgeView = memo(function HubEdgeView(props: EdgeProps<HubEdge>) {
  const { id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd, markerStart, selected } = props;
  const d = { path: "smooth", arrow: "end", ...(data ?? {}) } as HubEdgeData;
  const s = useAbsNode(source);
  const t = useAbsNode(target);
  const ctx = useContext(EditorCtx);
  const rf = useReactFlow();
  const route = useMemo(() => {
    if (s && t) return edgeRoute({ id, source, target, sourceHandle: props.sourceHandleId, targetHandle: props.targetHandleId, data: d } as HubEdge, s, t);
    const args = { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition };
    const [path, lx, ly] = getSmoothStepPath({ ...args, borderRadius: 14, offset: 22 });
    return { d: path, points: [], label: { x: lx, y: ly }, start: { x: sourceX, y: sourceY }, end: { x: targetX, y: targetY }, corners: [] };
  }, [s, t, data, sourceX, sourceY, targetX, targetY]); // eslint-disable-line react-hooks/exhaustive-deps
  const color = d.color ?? "#64748b";
  const way = d.points ?? [];

  // trascinamento di un punto intermedio (anche nuovo, dai «+» a metà dei tratti)
  const startDrag = (e: React.PointerEvent, index: number, insert: boolean) => {
    if (!ctx || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    ctx.record();
    let pts = [...way];
    if (insert) pts.splice(index, 0, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    const move = (ev: PointerEvent) => {
      const p = rf.screenToFlowPosition({ x: ev.clientX, y: ev.clientY });
      const snapPt = ev.altKey ? p : { x: Math.round(p.x / 10) * 10, y: Math.round(p.y / 10) * 10 };
      pts = pts.map((q, k) => (k === index ? snapPt : q));
      ctx.setEdgePoints(id, pts);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    ctx.setEdgePoints(id, pts);
  };
  const corners = route.corners.length ? route.corners : [route.start, route.end];
  const sLabel = d.sourceLabel ? alongPath(route.points.length ? route.points : [route.start, route.end], 26) : null;
  const tLabel = d.targetLabel ? alongPath(route.points.length ? route.points : [route.start, route.end], 26, true) : null;
  return (
    <>
      <BaseEdge
        path={route.d}
        markerEnd={markerEnd}
        markerStart={markerStart}
        className={clsx(d.animated && "hub-edge-animated")}
        style={{ stroke: selected ? "var(--accent)" : color, strokeWidth: (d.width ?? 1.75) + (selected ? 0.5 : 0), strokeDasharray: d.dashed || d.animated ? "6 5" : undefined }}
        interactionWidth={18}
      />
      {d.linkType === "trunk" && <path d={route.d} fill="none" stroke="var(--panel)" strokeWidth={Math.max(1, (d.width ?? 3) / 3)} pointerEvents="none" />}
      <EdgeLabelRenderer>
        {d.label && (
          <div
            className="nodrag nopan absolute rounded-full border bg-panel px-2 py-0.5 text-[11px] font-medium text-text shadow-sm"
            style={{ transform: `translate(-50%, -50%) translate(${route.label.x}px, ${route.label.y}px)`, borderColor: `color-mix(in srgb, ${color} 35%, var(--line))`, pointerEvents: "all" }}
          >
            {d.label}
          </div>
        )}
        {sLabel && (
          <div className="hub-port-label nodrag nopan absolute" style={{ transform: `translate(-50%, -50%) translate(${sLabel.x}px, ${sLabel.y}px)` }}>
            {d.sourceLabel}
          </div>
        )}
        {tLabel && (
          <div className="hub-port-label nodrag nopan absolute" style={{ transform: `translate(-50%, -50%) translate(${tLabel.x}px, ${tLabel.y}px)` }}>
            {d.targetLabel}
          </div>
        )}
        {selected && ctx && !ctx.readOnly && (
          <>
            {way.map((p, k) => (
              <div
                key={`w${k}`}
                title="Trascina per spostare · doppio clic per togliere il punto"
                onPointerDown={(e) => startDrag(e, k, false)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  ctx.record();
                  const next = way.filter((_, j) => j !== k);
                  ctx.setEdgePoints(id, next.length ? next : undefined);
                }}
                className="hub-waypoint nodrag nopan absolute"
                style={{ transform: `translate(-50%, -50%) translate(${p.x}px, ${p.y}px)` }}
              />
            ))}
            {corners.slice(1).map((p, k) => {
              const a = corners[k];
              return (
                <div
                  key={`m${k}`}
                  title="Trascina per aggiungere un punto intermedio"
                  onPointerDown={(e) => startDrag(e, k, true)}
                  className="hub-waypoint-add nodrag nopan absolute"
                  style={{ transform: `translate(-50%, -50%) translate(${(a.x + p.x) / 2}px, ${(a.y + p.y) / 2}px)` }}
                />
              );
            })}
          </>
        )}
      </EdgeLabelRenderer>
    </>
  );
});

export const nodeTypes = { device: DeviceNodeView, shape: ShapeNodeView, zone: ZoneNodeView, note: NoteNodeView, chassis: ChassisNodeView, vdom: VdomNodeView, point: PointNodeView };
export const edgeTypes = { hub: HubEdgeView };

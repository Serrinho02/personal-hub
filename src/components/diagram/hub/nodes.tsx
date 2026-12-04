import { BaseEdge, EdgeLabelRenderer, getBezierPath, getSmoothStepPath, getStraightPath, Handle, NodeResizer, Position, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import clsx from "clsx";
import { memo } from "react";
import { Link2, Server } from "lucide-react";
import { deviceDef, ICON_CHOICES, type ShapeKind } from "./catalog";

/** kind = chiave del catalogo, oppure "custom" con immagine importata o icona della raccolta. */
export type DeviceData = { kind: string; label: string; sub?: string; color?: string; image?: string; icon?: string; /** collegato all'inventario: etichetta e dettagli si aggiornano da soli */ deviceId?: string };

export const deviceColor = (d: DeviceData) => d.color ?? deviceDef(d.kind)?.color ?? "#64748b";
export const deviceIcon = (d: DeviceData) => deviceDef(d.kind)?.icon ?? (d.icon ? ICON_CHOICES[d.icon] : undefined) ?? Server;
export type ShapeData = { shape: ShapeKind; label: string; color?: string };
export type ZoneData = { label: string; color: string };
export type NoteData = { label: string };
export type HubEdgeData = { label?: string; path: "smooth" | "step" | "straight" | "bezier"; arrow: "none" | "end" | "both"; dashed?: boolean; color?: string; animated?: boolean; width?: number };

export type DeviceNode = Node<DeviceData, "device">;
export type ShapeNode = Node<ShapeData, "shape">;
export type ZoneNode = Node<ZoneData, "zone">;
export type NoteNode = Node<NoteData, "note">;
export type HubNode = DeviceNode | ShapeNode | ZoneNode | NoteNode;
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

export const HubEdgeView = memo(function HubEdgeView(props: EdgeProps<HubEdge>) {
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd, markerStart, selected } = props;
  const d = data ?? { path: "smooth", arrow: "end" };
  const args = { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition };
  const [path, labelX, labelY] =
    d.path === "straight" ? getStraightPath(args) : d.path === "bezier" ? getBezierPath(args) : getSmoothStepPath({ ...args, borderRadius: d.path === "step" ? 0 : 14, offset: 22 });
  const color = d.color ?? "#64748b";
  return (
    <>
      <BaseEdge
        path={path}
        markerEnd={markerEnd}
        markerStart={markerStart}
        className={clsx(d.animated && "hub-edge-animated")}
        style={{ stroke: selected ? "var(--accent)" : color, strokeWidth: (d.width ?? 1.75) + (selected ? 0.5 : 0), strokeDasharray: d.dashed || d.animated ? "6 5" : undefined }}
        interactionWidth={18}
      />
      {d.label && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan absolute rounded-full border bg-panel px-2 py-0.5 text-[11px] font-medium text-text shadow-sm"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, borderColor: `color-mix(in srgb, ${color} 35%, var(--line))`, pointerEvents: "all" }}
          >
            {d.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

export const nodeTypes = { device: DeviceNodeView, shape: ShapeNodeView, zone: ZoneNodeView, note: NoteNodeView };
export const edgeTypes = { hub: HubEdgeView };

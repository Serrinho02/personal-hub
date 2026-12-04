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
  type FinalConnectionState,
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
  Pencil,
  Plus,
  Grid3x3,
  Map as MapIcon,
  Redo2,
  Search,
  StickyNote,
  type LucideIcon,
  Trash2,
  Undo2, Link2, Boxes, SquareDashed, Spline, RotateCcw, Plus as PlusIcon, Eraser } from "lucide-react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { newId } from "../../../core/ids";
import { Input, Select, Textarea } from "../../ui";
import { svgToDataUrl, type CanvasHandle, type CanvasProps } from "../types";
import { sceneToSvg, svgToPng } from "./exportSvg";
import { buildOfficeScene } from "./officeModel";
import { COLORS, DEVICES, GROUPS, ICON_CHOICES, SHAPES, VENDORS, ZONES, type DeviceDef, type Vendor } from "./catalog";
import { CustomDeviceDialog, importIcons } from "./CustomDevices";
import { deviceColor, EditorCtx, edgeTypes, nodeTypes, type HubEdge, type HubEdgeData, type HubNode, type LinkType } from "./nodes";
import { nodeSize } from "./geometry";
import type { CustomDeviceDef } from "../../../core/types";
import { list, useHub } from "../../../store/hub";
import { useUi } from "../../../store/ui";
import { withDescendants } from "../../../core/projectTree";
import { deviceDef } from "./catalog";
import { nodeDataFor } from "./inventory";
import { DEFAULT_EDGE, EMPTY_HUB, styledEdge, type HubScene } from "./templates";

const MIME = "application/x-hub-node";
type Template = { type: HubNode["type"] | "compound"; data: Record<string, unknown>; w?: number; h?: number };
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

const VDOM_COLORS = ["#64748b", "#3b82f6", "#f97316", "#10b981", "#8b5cf6", "#ec4899"];

/** React Flow vuole i contenitori prima dei loro figli. */
function parentsFirst(ns: HubNode[]): HubNode[] {
  const ids = new Set(ns.map((n) => n.id));
  const out: HubNode[] = [];
  const done = new Set<string>();
  const visit = (n: HubNode, depth = 0) => {
    if (done.has(n.id)) return;
    if (n.parentId && ids.has(n.parentId) && !done.has(n.parentId) && depth < 8) visit(ns.find((x) => x.id === n.parentId)!, depth + 1);
    done.add(n.id);
    out.push(n);
  };
  ns.forEach((n) => visit(n));
  return out;
}

/** Insieme degli id più tutti i nodi contenuti (VDOM dentro i firewall). */
function withChildren(ids: Set<string>, nodes: HubNode[]): Set<string> {
  const out = new Set(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of nodes) if (n.parentId && out.has(n.parentId) && !out.has(n.id)) (out.add(n.id), (grew = true));
  }
  return out;
}

// ------------------------------------------------------------------ tavolozza

type AddFn = (tpl: Template) => void;

function PaletteItem({ tpl, title, children, onAdd, onEdit }: { tpl: Template; title: string; children: ReactNode; onAdd: AddFn; onEdit?: () => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      title={`${title} · clic per aggiungere, oppure trascina sul foglio`}
      onDragStart={(e) => {
        e.dataTransfer.setData(MIME, JSON.stringify(tpl));
        e.dataTransfer.setData("text/plain", title);
        e.dataTransfer.effectAllowed = "copy";
      }}
      onClick={() => onAdd(tpl)}
      onKeyDown={(e) => e.key === "Enter" && onAdd(tpl)}
      onContextMenu={
        onEdit
          ? (e) => {
              e.preventDefault();
              onEdit();
            }
          : undefined
      }
      className="group relative flex cursor-grab select-none flex-col items-center gap-1 rounded-lg p-1.5 text-center text-[10.5px] leading-tight text-muted hover:bg-hover hover:text-text active:cursor-grabbing"
    >
      {children}
      {onEdit && (
        <span
          role="button"
          title="Modifica"
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          className="absolute right-0.5 top-0.5 hidden rounded bg-panel p-0.5 text-faint shadow-sm hover:text-text group-hover:block"
        >
          <Pencil size={10} />
        </span>
      )}
    </div>
  );
}

function DeviceTile({ color, image, Icon }: { color: string; image?: string; Icon?: LucideIcon }) {
  return (
    <span className="flex h-9 w-9 items-center justify-center rounded-xl border" style={{ color, background: image ? "#fff" : `color-mix(in srgb, ${color} 12%, var(--panel))`, borderColor: `color-mix(in srgb, ${color} 30%, var(--panel))` }}>
      {image ? <img src={image} alt="" draggable={false} className="h-7 w-7 object-contain" /> : Icon ? <Icon size={18} strokeWidth={1.8} /> : null}
    </span>
  );
}

const SectionLabel = ({ children }: { children: ReactNode }) => <div className="px-1.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-faint">{children}</div>;

type PaletteTab = Vendor | "mine" | "shapes" | "inventory";
const TABS: { id: PaletteTab; label: string; color?: string }[] = [
  { id: "generic", label: "Generici" },
  { id: "fortinet", label: "Fortinet", color: VENDORS.fortinet.color },
  { id: "cisco", label: "Cisco", color: VENDORS.cisco.color },
  { id: "aruba", label: "Aruba", color: VENDORS.aruba.color },
  { id: "juniper", label: "Juniper", color: VENDORS.juniper.color },
  { id: "inventory", label: "Inventario" },
  { id: "mine", label: "I miei" },
  { id: "shapes", label: "Forme" },
];

function Palette({ onAdd, projectId }: { onAdd: AddFn; projectId?: string }) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<PaletteTab>(() => {
    try {
      return (localStorage.getItem("personal-hub-palette-tab") as PaletteTab) || "generic";
    } catch {
      return "generic";
    }
  });
  const [editing, setEditing] = useState<CustomDeviceDef | "new" | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const custom = useHub((s) => s.settings.customDevices);
  const pick = (t: PaletteTab) => {
    setTab(t);
    try {
      localStorage.setItem("personal-hub-palette-tab", t);
    } catch {
      /* solo preferenza locale */
    }
  };
  const needle = q.trim().toLowerCase();
  const match = (...parts: (string | undefined)[]) => !needle || parts.filter(Boolean).join(" ").toLowerCase().includes(needle);
  const all = Object.entries(DEVICES) as [string, DeviceDef][];
  const showVendor = (v: Vendor) => (needle ? true : tab === v);
  const showShapes = needle ? true : tab === "shapes";
  const showMine = needle ? true : tab === "mine";
  const showInventory = needle ? true : tab === "inventory";
  const devicesMap = useHub((s) => s.devices);
  const projects = useHub((s) => s.projects);
  const inventory = useMemo(() => {
    const scope = projectId ? withDescendants(projectId, projects) : [];
    return list(devicesMap)
      .filter((d) => d.status !== "retired" && match(d.name, d.mgmtIp, d.model, d.vendor, d.location, d.role))
      .sort((a, b) => Number(!!b.projectId && scope.includes(b.projectId)) - Number(!!a.projectId && scope.includes(a.projectId)) || a.name.localeCompare(b.name, "it", { numeric: true }));
  }, [devicesMap, projects, projectId, needle]); // eslint-disable-line react-hooks/exhaustive-deps

  const showTools = needle ? match("firewall vdom virtual domain flusso freccia flow percorso punto libero") : tab === "generic" || tab === "fortinet" || tab === "shapes";
  const tools = showTools ? (
    <section className="mb-1" aria-label="Strumenti di rete">
      <SectionLabel>Strumenti di rete</SectionLabel>
      <div className="grid grid-cols-3 gap-0.5">
        <PaletteItem onAdd={onAdd} title={tab === "fortinet" ? "FortiGate con VDOM" : "Firewall con VDOM"} tpl={{ type: "compound", data: { build: "vdom", vendor: tab === "fortinet" ? "fortinet" : "generic" } }}>
          <span className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-red-300 bg-red-50 text-red-600 dark:bg-red-950/40">
            <Boxes size={17} />
          </span>
          {tab === "fortinet" ? "FortiGate VDOM" : "Firewall VDOM"}
        </PaletteItem>
        <PaletteItem onAdd={onAdd} title="Contesto virtuale (VDOM / VRF / context) da mettere dentro un firewall" tpl={{ type: "compound", data: { build: "vdom-only" } }}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-300 bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40">
            <SquareDashed size={17} />
          </span>
          VDOM
        </PaletteItem>
        <PaletteItem onAdd={onAdd} title="Freccia di flusso libera: trascina le estremità dove vuoi e aggiungi punti intermedi" tpl={{ type: "compound", data: { build: "flow" } }}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40">
            <Spline size={17} />
          </span>
          Flusso
        </PaletteItem>
      </div>
    </section>
  ) : null;

  const vendorBlocks = (Object.keys(VENDORS) as Vendor[])
    .filter(showVendor)
    .map((v) => {
      const items = all.filter(([, d]) => d.vendor === v && match(d.label, d.keywords, d.group, v !== "generic" ? VENDORS[v].label : undefined));
      if (!items.length) return null;
      return (
        <div key={v}>
          {needle && <div className="mx-1.5 mt-2 border-b border-line pb-1 text-[11px] font-semibold" style={{ color: v === "generic" ? undefined : VENDORS[v].color }}>{VENDORS[v].label}</div>}
          {GROUPS.map((g) => {
            const inGroup = items.filter(([, d]) => d.group === g);
            if (!inGroup.length) return null;
            return (
              <section key={g} className="mb-1">
                <SectionLabel>{g}</SectionLabel>
                <div className="grid grid-cols-3 gap-0.5">
                  {inGroup.map(([kind, d]) => (
                    <PaletteItem key={kind} onAdd={onAdd} title={v === "generic" ? d.label : `${VENDORS[v].label} ${d.label}`} tpl={{ type: "device", data: { kind, label: d.label } }}>
                      <DeviceTile color={d.color} Icon={d.icon} />
                      {d.label}
                    </PaletteItem>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      );
    });

  const mine = custom.filter((d) => match(d.label, d.vendor));

  return (
    <aside className="flex w-[232px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="relative px-2.5 pt-2.5">
        <Search size={13} className="absolute left-5 top-5 text-faint" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca (es. ISE, FortiGate, switch)" className="h-8 pl-7" />
      </div>
      {!needle && (
        <div className="flex flex-wrap gap-1 px-2.5 pb-1 pt-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => pick(t.id)}
              className={clsx("flex h-6 items-center gap-1 rounded-full border px-2 text-[11px] font-medium", tab === t.id ? "border-accent/40 bg-accent-soft text-accent" : "border-line text-muted hover:bg-hover")}
            >
              {t.color && <span className="h-1.5 w-1.5 rounded-full" style={{ background: t.color }} />}
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {tools}
        {vendorBlocks}
        {showInventory && (inventory.length > 0 || !needle) && (
          <section className="mb-1" aria-label="Dispositivi dell'inventario">
            {needle ? <div className="mx-1.5 mt-2 border-b border-line pb-1 text-[11px] font-semibold">Inventario</div> : <SectionLabel>Dall'inventario</SectionLabel>}
            {inventory.length === 0 ? (
              <div className="px-2 py-2 text-[11.5px] leading-snug text-faint">L'inventario è vuoto: aggiungi i dispositivi da Rete › Inventario dispositivi, poi trascinali qui. IP e modello restano aggiornati.</div>
            ) : (
              <div className="flex flex-col">
                {inventory.slice(0, needle ? 12 : 200).map((d) => {
                  const data = nodeDataFor(d);
                  const def = deviceDef(data.kind);
                  const tpl: Template = { type: "device", data };
                  return (
                    <div
                      key={d.id}
                      role="button"
                      tabIndex={0}
                      draggable
                      data-inventory={d.id}
                      title={`${data.label} · clic per aggiungere, oppure trascina sul foglio`}
                      onDragStart={(e) => (e.dataTransfer.setData(MIME, JSON.stringify(tpl)), e.dataTransfer.setData("text/plain", data.label), (e.dataTransfer.effectAllowed = "copy"))}
                      onClick={() => onAdd(tpl)}
                      onKeyDown={(e) => e.key === "Enter" && onAdd(tpl)}
                      className="flex cursor-grab select-none items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-hover active:cursor-grabbing"
                    >
                      <span className="scale-[0.8]">
                        <DeviceTile color={def?.color ?? "#64748b"} Icon={def?.icon} />
                      </span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate text-[12px] font-medium">{data.label}</span>
                        <span className="block truncate font-mono text-[10.5px] text-muted">{d.mgmtIp || d.model || "—"}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
        {showMine && (
          <section className="mb-1">
            {needle ? mine.length > 0 && <div className="mx-1.5 mt-2 border-b border-line pb-1 text-[11px] font-semibold">I miei dispositivi</div> : <SectionLabel>I miei dispositivi</SectionLabel>}
            {(mine.length > 0 || !needle) && (
              <div className="grid grid-cols-3 gap-0.5">
                {mine.map((d) => (
                  <PaletteItem key={d.id} onAdd={onAdd} onEdit={() => setEditing(d)} title={d.vendor ? `${d.vendor} ${d.label}` : d.label} tpl={{ type: "device", data: { kind: "custom", label: d.label, color: d.color, image: d.image, icon: d.image ? undefined : d.icon } }}>
                    <DeviceTile color={d.color} image={d.image} Icon={d.icon ? ICON_CHOICES[d.icon] : undefined} />
                    {d.label}
                  </PaletteItem>
                ))}
                {!needle && (
                  <button type="button" onClick={() => setEditing("new")} className="flex flex-col items-center gap-1 rounded-lg p-1.5 text-[10.5px] text-muted hover:bg-hover hover:text-text">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-dashed border-line">
                      <Plus size={16} />
                    </span>
                    Nuovo
                  </button>
                )}
              </div>
            )}
            {!needle && (
              <div className="mt-2 px-1.5 text-[10.5px] leading-snug text-faint">
                <button type="button" onClick={() => importRef.current?.click()} className="font-medium text-accent hover:underline">
                  Importa più icone…
                </button>{" "}
                SVG o PNG, un dispositivo per file: ideale per le icone ufficiali dei vendor. Tasto destro su un dispositivo per modificarlo.
                <input
                  ref={importRef}
                  type="file"
                  multiple
                  accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const files = e.target.files;
                    if (files?.length) await importIcons(Array.from(files));
                    e.target.value = "";
                  }}
                />
              </div>
            )}
          </section>
        )}
        {showShapes && SHAPES.some((x) => match(x.label)) && (
          <section className="mb-1">
            <SectionLabel>Flusso e forme</SectionLabel>
            <div className="grid grid-cols-3 gap-0.5">
              {SHAPES.filter((x) => match(x.label)).map((x) => (
                <PaletteItem key={x.kind} onAdd={onAdd} title={x.label} tpl={{ type: "shape", data: { shape: x.kind, label: x.kind === "text" ? "Testo" : x.label }, w: x.w, h: x.h }}>
                  <ShapeIcon kind={x.kind} />
                  {x.label}
                </PaletteItem>
              ))}
            </div>
          </section>
        )}
        {(showShapes || (needle && match("zona"))) && ZONES.some((z) => match(z.label, "zona")) && (
          <section className="mb-1">
            <SectionLabel>Zone</SectionLabel>
            <div className="flex flex-col gap-1 px-1">
              {ZONES.filter((z) => match(z.label, "zona")).map((z) => {
                const tpl: Template = { type: "zone", data: { label: z.label, color: z.color }, w: 320, h: 220 };
                return (
                  <div
                    key={z.label}
                    role="button"
                    tabIndex={0}
                    draggable
                    onDragStart={(e) => (e.dataTransfer.setData(MIME, JSON.stringify(tpl)), e.dataTransfer.setData("text/plain", z.label))}
                    onClick={() => onAdd(tpl)}
                    title="Clic per aggiungere, oppure trascina sul foglio"
                    className="cursor-grab select-none rounded-lg border border-dashed px-2.5 py-1.5 text-[11.5px] font-medium hover:brightness-95"
                    style={{ borderColor: z.color, color: z.color, background: `color-mix(in srgb, ${z.color} 7%, transparent)` }}
                  >
                    {z.label}
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {(showShapes || (needle && match("nota"))) && match("nota", "annotazione") && (
          <section>
            <SectionLabel>Annotazioni</SectionLabel>
            <div className="grid grid-cols-3 gap-0.5">
              <PaletteItem onAdd={onAdd} title="Nota" tpl={{ type: "note", data: { label: "Nota" }, w: 160, h: 90 }}>
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                  <StickyNote size={17} />
                </span>
                Nota
              </PaletteItem>
            </div>
          </section>
        )}
      </div>
      <div className="border-t border-line px-3 py-2 text-[10.5px] leading-snug text-faint">Clic o trascina per aggiungere · collega dai punti sui bordi · tasto destro trascinato per spostare la vista</div>
      <CustomDeviceDialog device={editing} onClose={() => setEditing(null)} />
    </aside>
  );
}

function ShapeIcon({ kind }: { kind: string }) {
  return (
    <svg viewBox="0 0 40 26" className="h-7 w-10 text-accent">
      {kind === "diamond" && <polygon points="20,1 39,13 20,25 1,13" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />}
      {kind === "ellipse" && <ellipse cx="20" cy="13" rx="18" ry="11" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />}
      {kind === "parallelogram" && <polygon points="7,2 39,2 33,24 1,24" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />}
      {kind === "document" && <path d="M2,2 H38 V20 C28,15 20,27 12,22 C8,20 4,21 2,23 Z" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />}
      {kind === "cylinder" && (
        <>
          <path d="M8,5 C8,0 32,0 32,5 V21 C32,26 8,26 8,21 Z" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />
          <path d="M8,5 C8,10 32,10 32,5" fill="none" stroke="currentColor" strokeWidth={1.3} />
        </>
      )}
      {["rect", "rounded", "pill"].includes(kind) && <rect x="2" y="4" width="36" height="18" rx={kind === "rect" ? 1 : kind === "pill" ? 9 : 4} fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={1.3} />}
      {kind === "text" && (
        <text x="20" y="18" textAnchor="middle" fontSize="14" fontWeight="600" fill="currentColor">
          Aa
        </text>
      )}
    </svg>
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
  addVdom(chassisId: string): void;
  clearPoints(edgeId: string): void;
  distribute(axis: "h" | "v"): void;
  labelRef: React.RefObject<HTMLTextAreaElement | null>;
}

/** Tipi di collegamento: stile pronto per i casi più comuni negli schemi di rete. */
const LINK_TYPES: { id: LinkType; label: string; data: Partial<HubEdgeData> }[] = [
  { id: "ethernet", label: "Ethernet", data: { color: "#64748b", width: 1.75, dashed: false, animated: false } },
  { id: "fiber", label: "Fibra", data: { color: "#f97316", width: 2.25, dashed: false, animated: false } },
  { id: "trunk", label: "Trunk / LAG", data: { color: "#334155", width: 4, dashed: false, animated: false } },
  { id: "vpn", label: "VPN / tunnel", data: { color: "#8b5cf6", width: 2, dashed: true, animated: false } },
  { id: "wireless", label: "Wireless", data: { color: "#0ea5e9", width: 1.75, dashed: true, animated: false } },
  { id: "ha", label: "HA / heartbeat", data: { color: "#14b8a6", width: 1.75, dashed: true, animated: false } },
  { id: "vlink", label: "Inter-VDOM", data: { color: "#8b5cf6", width: 1.75, dashed: true, animated: false } },
  { id: "flow", label: "Flusso di traffico", data: { color: "#10b981", width: 2.5, dashed: false, animated: true, arrow: "end" } },
];

/** Collega il nodo a un dispositivo dell'inventario (o lo scollega). */
function InventoryLink({ api, nodeId, deviceId }: { api: Api; nodeId: string; deviceId?: string }) {
  const devicesMap = useHub((s) => s.devices);
  const navigate = useUi((s) => s.navigate);
  const device = deviceId ? devicesMap[deviceId] : undefined;
  const all = useMemo(() => list(devicesMap).filter((d) => d.status !== "retired").sort((a, b) => a.name.localeCompare(b.name, "it", { numeric: true })), [devicesMap]);
  if (deviceId)
    return (
      <div className="rounded-lg border border-accent/30 bg-accent-soft/60 p-2.5 text-[12px]" aria-label="Collegamento all'inventario">
        <div className="flex items-center gap-1.5 font-semibold text-accent">
          <Link2 size={13} /> {device ? "Dall'inventario" : "Dispositivo eliminato"}
        </div>
        <div className="mt-0.5 text-muted">{device ? "Nome, IP e modello si aggiornano da soli." : "Il dispositivo non è più nell'inventario."}</div>
        <div className="mt-2 flex gap-1.5">
          {device && (
            <button type="button" onClick={() => navigate({ page: "network", id: device.id })} className="rounded-md border border-line bg-panel px-2 py-1 font-medium hover:border-accent/50">
              Apri scheda
            </button>
          )}
          {device && (
            <button type="button" onClick={() => void import("../../../lib/ssh").then((m) => m.connectSsh(device))} className="rounded-md border border-line bg-panel px-2 py-1 font-medium hover:border-accent/50">
              SSH
            </button>
          )}
          <button type="button" onClick={() => api.updateNodeData(nodeId, { deviceId: undefined })} className="rounded-md border border-line bg-panel px-2 py-1 font-medium text-muted hover:text-text">
            Scollega
          </button>
        </div>
      </div>
    );
  if (!all.length) return null;
  return (
    <Prop label="Collega all'inventario">
      <Select value="" aria-label="Collega a un dispositivo dell'inventario" onChange={(e) => e.target.value && devicesMap[e.target.value] && api.updateNodeData(nodeId, { ...nodeDataFor(devicesMap[e.target.value]), color: undefined, image: undefined, icon: undefined, labelCustom: false, subCustom: false })}>
        <option value="">Scegli un dispositivo…</option>
        {all.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name || d.mgmtIp} {d.mgmtIp && d.name ? `· ${d.mgmtIp}` : ""}
          </option>
        ))}
      </Select>
    </Prop>
  );
}

function RestoreBtn({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title="Torna al valore dell'inventario" className="mt-1 flex items-center gap-1 text-[11.5px] font-medium text-accent hover:underline">
      <RotateCcw size={11} /> Usa il valore dell'inventario
    </button>
  );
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
          <div className="text-[13px] font-semibold">{node.type === "device" ? "Dispositivo" : node.type === "zone" ? "Zona" : node.type === "note" ? "Nota" : node.type === "chassis" ? "Firewall con VDOM" : node.type === "vdom" ? "VDOM" : node.type === "point" ? "Estremità libera" : "Forma"}</div>
          {node.type === "point" && <p className="text-[12px] leading-snug text-muted">Trascinala dove vuoi, oppure trascina da qui un nuovo collegamento. Sparisce quando elimini il collegamento.</p>}
          {(node.type === "device" || node.type === "chassis") && <InventoryLink api={api} nodeId={node.id} deviceId={node.data.deviceId} />}
          {node.type !== "point" && (
            <Prop label={node.type === "vdom" ? "Nome del VDOM" : "Etichetta"}>
              <Textarea
                ref={api.labelRef}
                rows={2}
                value={String((node.data as { label?: string }).label ?? "")}
                onChange={(e) => api.updateNodeData(node.id, { label: e.target.value, ...((node.type === "device" || node.type === "chassis") && node.data.deviceId ? { labelCustom: true } : {}) })}
                className="text-[13px]"
              />
              {(node.type === "device" || node.type === "chassis") && node.data.deviceId && node.data.labelCustom && <RestoreBtn onClick={() => api.updateNodeData(node.id, { labelCustom: false })} />}
            </Prop>
          )}
          {(node.type === "device" || node.type === "chassis" || node.type === "vdom") && (
            <Prop label={node.type === "vdom" ? "Dettagli (interfacce, reti, policy…)" : "Dettagli (IP, modello, VLAN…)"}>
              <Textarea
                rows={node.type === "vdom" ? 3 : 2}
                value={node.data.sub ?? ""}
                onChange={(e) => api.updateNodeData(node.id, { sub: e.target.value || undefined, ...(node.type !== "vdom" && node.data.deviceId ? { subCustom: true } : {}) })}
                className="font-mono text-[12px]"
                placeholder={node.type === "vdom" ? "es. port3 · 10.20.0.1/24" : "es. 10.0.0.1"}
              />
              {node.type !== "vdom" && node.data.deviceId && node.data.subCustom && <RestoreBtn onClick={() => api.updateNodeData(node.id, { subCustom: false })} />}
            </Prop>
          )}
          {node.type === "chassis" && (
            <>
              <Prop label="Nome dei contesti">
                <Input value={node.data.vdomLabel ?? "VDOM"} onChange={(e) => api.updateNodeData(node.id, { vdomLabel: e.target.value })} placeholder="VDOM, VRF, context…" />
              </Prop>
              <button type="button" onClick={() => api.addVdom(node.id)} className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-dashed border-accent/50 text-[12.5px] font-semibold text-accent hover:bg-accent-soft">
                <PlusIcon size={14} /> Aggiungi {node.data.vdomLabel ?? "VDOM"}
              </button>
              <p className="-mt-2 text-[11.5px] leading-snug text-faint">I {node.data.vdomLabel ?? "VDOM"} si spostano con il firewall. Collegali tra loro per i link inter-VDOM e verso l'esterno per i flussi.</p>
            </>
          )}
          {node.type === "vdom" && node.parentId && (
            <button type="button" onClick={() => api.addVdom(node.parentId!)} className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-dashed border-accent/50 text-[12.5px] font-semibold text-accent hover:bg-accent-soft">
              <PlusIcon size={14} /> Aggiungi un altro VDOM
            </button>
          )}
          {(node.type === "device" || node.type === "chassis") && (
            <>
              {node.data.kind !== "custom" && (
                <Prop label="Tipo">
                  <Select value={node.data.kind} onChange={(e) => api.updateNodeData(node.id, { kind: e.target.value, color: undefined, image: undefined, icon: undefined })}>
                    {(Object.keys(VENDORS) as Vendor[]).map((v) => (
                      <optgroup key={v} label={VENDORS[v].label}>
                        {(Object.entries(DEVICES) as [string, DeviceDef][])
                          .filter(([, d]) => d.vendor === v)
                          .map(([k, d]) => (
                            <option key={k} value={k}>
                              {d.label}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </Select>
                </Prop>
              )}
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
          {node.type !== "note" && node.type !== "point" && (
            <Prop label="Colore">
              <Swatches value={node.type === "device" || node.type === "chassis" ? deviceColor(node.data) : (node.data as { color?: string }).color} onChange={(color) => api.updateNodeData(node.id, { color })} />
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
          <Prop label="Tipo">
            <Select aria-label="Tipo di collegamento" value={edge.data?.linkType ?? "custom"} onChange={(e) => { const t = LINK_TYPES.find((x) => x.id === e.target.value); if (t) api.updateEdgeData(edge.id, { ...t.data, linkType: t.id }); }}>
              <option value="custom" disabled>Personalizzato</option>
              {LINK_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Prop>
          <Prop label="Etichetta">
            <Textarea ref={api.labelRef} rows={1} value={edge.data?.label ?? ""} onChange={(e) => api.updateEdgeData(edge.id, { label: e.target.value || undefined })} placeholder="es. VLAN 10, HTTPS 443" className="text-[13px]" />
          </Prop>
          <Prop label="Porte alle estremità">
            <div className="grid grid-cols-2 gap-1.5">
              <Input aria-label="Porta di partenza" value={edge.data?.sourceLabel ?? ""} onChange={(e) => api.updateEdgeData(edge.id, { sourceLabel: e.target.value || undefined })} placeholder="da: port1" className="h-8 font-mono text-[12px]" />
              <Input aria-label="Porta di arrivo" value={edge.data?.targetLabel ?? ""} onChange={(e) => api.updateEdgeData(edge.id, { targetLabel: e.target.value || undefined })} placeholder="a: Gi1/0/1" className="h-8 font-mono text-[12px]" />
            </div>
          </Prop>
          <Prop label="Aggancio">
            <div className="grid grid-cols-2 overflow-hidden rounded-md border border-line text-[11.5px]">
              <button type="button" onClick={() => api.updateEdgeData(edge.id, { floating: true })} className={clsx("py-1.5", edge.data?.floating ? "bg-accent text-white" : "hover:bg-hover")}>
                Al bordo
              </button>
              <button type="button" onClick={() => api.updateEdgeData(edge.id, { floating: false })} className={clsx("py-1.5", !edge.data?.floating ? "bg-accent text-white" : "hover:bg-hover")}>
                Punti fissi
              </button>
            </div>
          </Prop>
          <div className="-mt-2 rounded-lg bg-panel-2 px-2.5 py-2 text-[11.5px] leading-snug text-muted">
            Trascina i <b className="text-text">+</b> sulla linea per aggiungere punti intermedi e disegnare il percorso del flusso; doppio clic su un punto per toglierlo.
            {(edge.data?.points?.length ?? 0) > 0 && (
              <button type="button" onClick={() => api.clearPoints(edge.id)} className="mt-1.5 flex items-center gap-1 font-semibold text-accent hover:underline">
                <Eraser size={12} /> Togli i {edge.data!.points!.length} punti intermedi
              </button>
            )}
          </div>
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
          {selNodes.length > 2 && (
            <Prop label="Distribuisci">
              <div className="grid grid-cols-2 gap-1">
                <button type="button" onClick={() => api.distribute("h")} className="h-8 rounded-md border border-line text-[12px] hover:bg-hover">
                  ↔ In orizzontale
                </button>
                <button type="button" onClick={() => api.distribute("v")} className="h-8 rounded-md border border-line text-[12px] hover:bg-hover">
                  ↕ In verticale
                </button>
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
  const clickOffset = useRef(-1);
  const zoneDrag = useRef<{ zoneId: string; start: { x: number; y: number }; children: Map<string, { x: number; y: number }> } | null>(null);
  const cb = useRef({ onChange, onReady });
  cb.current = { onChange, onReady };
  const state = useRef({ nodes, edges });
  state.current = { nodes, edges };

  // nodi collegati all'inventario: nome, IP e modello seguono la scheda del dispositivo
  const devicesMap = useHub((s) => s.devices);
  useEffect(() => {
    setNodes((ns) => {
      let changed = false;
      const next = ns.map((n) => {
        if ((n.type !== "device" && n.type !== "chassis") || !n.data.deviceId) return n;
        const d = devicesMap[n.data.deviceId];
        if (!d) return n;
        const want = nodeDataFor(d);
        const label = n.data.labelCustom ? n.data.label : want.label;
        const sub = n.data.subCustom ? n.data.sub : want.sub;
        if (n.data.label === label && (n.data.sub ?? undefined) === (sub ?? undefined)) return n;
        changed = true;
        return { ...n, data: { ...n.data, label, sub } } as HubNode;
      });
      return changed ? next : ns;
    });
  }, [devicesMap]);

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

  const lastRecord = useRef(0);
  const record = useCallback(() => {
    // più modifiche nello stesso istante (es. elimina nodi + collegamenti) = un solo passo di «annulla»
    const now = Date.now();
    if (now - lastRecord.current < 60) return;
    lastRecord.current = now;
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
      const ids = withChildren(new Set(state.current.nodes.filter((n) => n.selected).map((n) => n.id)), state.current.nodes);
      setNodes((ns) => ns.filter((n) => !ids.has(n.id)));
      setEdges((es) => es.filter((e) => !e.selected && !ids.has(e.source) && !ids.has(e.target)));
    },
    addVdom: (chassisId) => {
      record();
      setNodes((ns) => {
        const ch = ns.find((n) => n.id === chassisId);
        if (!ch) return ns;
        const kids = ns.filter((n) => n.parentId === chassisId);
        const { w: cw, h: ch_h } = nodeSize(ch);
        const vw = 190;
        const vh = 120;
        // prossimo posto libero in riga, poi a capo
        const cols = Math.max(1, Math.floor((cw - 20) / (vw + 20)));
        const i = kids.length;
        const x = 20 + (i % cols) * (vw + 20);
        const y = 66 + Math.floor(i / cols) * (vh + 20);
        const grown = { ...ch, width: Math.max(cw, x + vw + 20), height: Math.max(ch_h, y + vh + 20) } as HubNode;
        const v = { id: newId(), type: "vdom", parentId: chassisId, extent: "parent", position: { x, y }, width: vw, height: vh, data: { label: `VDOM-${i + 1}`, color: VDOM_COLORS[i % VDOM_COLORS.length] }, selected: true } as HubNode;
        return [...ns.map((n) => (n.id === chassisId ? { ...grown, selected: false } : { ...n, selected: false })), v];
      });
    },
    distribute: (axis) => {
      record();
      const sel = state.current.nodes.filter((n) => n.selected && !n.parentId);
      if (sel.length < 3) return;
      const key = (n: HubNode) => (axis === "h" ? n.position.x + nodeSize(n).w / 2 : n.position.y + nodeSize(n).h / 2);
      const sorted = [...sel].sort((a, b) => key(a) - key(b));
      const first = key(sorted[0]);
      const step = (key(sorted[sorted.length - 1]) - first) / (sorted.length - 1);
      const want = new Map(sorted.map((n, i) => [n.id, first + step * i]));
      setNodes((ns) =>
        ns.map((n) => {
          const c = want.get(n.id);
          if (c === undefined) return n;
          const { w, h } = nodeSize(n);
          return { ...n, position: axis === "h" ? { x: Math.round(c - w / 2), y: n.position.y } : { x: n.position.x, y: Math.round(c - h / 2) } };
        }),
      );
    },
    clearPoints: (id) => {
      record();
      setEdges((es) => es.map((e) => (e.id === id ? styledEdge({ ...e, data: { ...DEFAULT_EDGE, ...e.data, points: undefined } }) : e)));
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
        return parentsFirst(front ? [...rest, { ...n, zIndex: z }] : [{ ...n, zIndex: z }, ...rest]);
      });
    },
  };

  const copy = () => {
    const ids = withChildren(new Set(state.current.nodes.filter((n) => n.selected).map((n) => n.id)), state.current.nodes);
    const sel = state.current.nodes.filter((n) => ids.has(n.id));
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
      return n;
    }).map((n) => {
      const inner = n.parentId && map.has(n.parentId);
      return { ...n, id: map.get(n.id)!, parentId: inner ? map.get(n.parentId!) : n.parentId, selected: !inner, position: inner ? n.position : { x: n.position.x + 40, y: n.position.y + 40 } } as HubNode;
    });
    const newEdges = clip.edges.map((e) => ({ ...e, id: newId(), source: map.get(e.source)!, target: map.get(e.target)!, selected: false }));
    clipboard.current = { nodes: clean(newNodes), edges: newEdges };
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), ...newNodes]);
    setEdges((es) => [...es, ...newEdges]);
  };

  const onNodesChange = useCallback(
    (changes: NodeChangeset<HubNode>) => {
      const list = changes.toArray();
      const removed = list.filter((c) => c.type === "remove").map((c) => (c as { id: string }).id);
      if (removed.length) record();
      setNodes((ns) => {
        const next = changes.applyTo(ns);
        if (!removed.length) return next;
        // eliminando un firewall spariscono anche i suoi VDOM
        const gone = withChildren(new Set(removed), ns);
        return next.filter((n) => !gone.has(n.id));
      });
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
      // collegamento «libero»: si aggancia al bordo più vicino e segue gli spostamenti
      setEdges((es) => addEdge(styledEdge({ ...c, id: newId(), type: "hub", data: { ...DEFAULT_EDGE, floating: true } } as HubEdge), es));
    },
    [record],
  );
  /** Rilasciato fuori da un punto di aggancio: sul corpo di un oggetto lo collega lì, sul foglio crea un'estremità libera. */
  const onConnectEnd = useCallback(
    (ev: MouseEvent | TouchEvent, st: FinalConnectionState) => {
      if (st.isValid === true || !st.fromNode) return;
      const pt = "changedTouches" in ev ? ev.changedTouches[0] : ev;
      const el = document.elementFromPoint(pt.clientX, pt.clientY)?.closest(".react-flow__node") as HTMLElement | null;
      const targetId = el?.dataset.id;
      const from = st.fromNode.id;
      if (targetId && targetId === from) return;
      record();
      if (targetId) {
        setEdges((es) => addEdge(styledEdge({ id: newId(), source: from, sourceHandle: st.fromHandle?.id ?? null, target: targetId, targetHandle: null, type: "hub", data: { ...DEFAULT_EDGE, floating: true } } as HubEdge), es));
        return;
      }
      const p = rf.screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
      const point = { id: newId(), type: "point", position: { x: p.x - 6, y: p.y - 6 }, data: {} } as HubNode;
      setNodes((ns) => [...ns, point]);
      setEdges((es) => [...es, styledEdge({ id: newId(), source: from, sourceHandle: st.fromHandle?.id ?? null, target: point.id, targetHandle: "c", type: "hub", data: { ...DEFAULT_EDGE, floating: true, arrow: "end" } } as HubEdge)]);
    },
    [record, rf],
  );
  // le estremità libere senza più collegamenti spariscono
  useEffect(() => {
    const used = new Set(edges.flatMap((e) => [e.source, e.target]));
    if (nodes.some((n) => n.type === "point" && !used.has(n.id))) setNodes((ns) => ns.filter((n) => n.type !== "point" || used.has(n.id)));
  }, [edges]); // eslint-disable-line react-hooks/exhaustive-deps

  const addTemplate = (tpl: Template, at?: { x: number; y: number }) => {
    if (tpl.type === "compound") return addCompound(String(tpl.data.build), tpl.data, at);
    let p = at;
    if (!p) {
      // clic sulla tavolozza: al centro della parte visibile, sfalsato se ripetuto
      const r = wrapper.current!.getBoundingClientRect();
      const c = rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      const k = (clickOffset.current = (clickOffset.current + 1) % 6);
      p = { x: c.x + k * 30, y: c.y + k * 30 };
    }
    const w = tpl.w ?? 124;
    const h = tpl.h ?? 90;
    const pos = { x: Math.round((p.x - w / 2) / 10) * 10, y: Math.round((p.y - (tpl.type === "device" ? 29 : h / 2)) / 10) * 10 };
    record();
    const node = { id: newId(), type: tpl.type, position: pos, data: tpl.data, selected: true, ...(tpl.type !== "device" ? { width: w, height: h } : {}), ...(tpl.type === "zone" ? { zIndex: -1 } : {}) } as HubNode;
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), node]);
    wrapper.current?.focus({ preventScroll: true });
  };
  /** Oggetti composti: firewall con VDOM, VDOM singolo, freccia di flusso. */
  const addCompound = (build: string, data: Record<string, unknown>, at?: { x: number; y: number }) => {
    let c = at;
    if (!c) {
      const r = wrapper.current!.getBoundingClientRect();
      c = rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    }
    const snapv = (v: number) => Math.round(v / 10) * 10;
    record();
    if (build === "flow") {
      const a = { id: newId(), type: "point", position: { x: snapv(c.x - 120), y: snapv(c.y) }, data: {} } as HubNode;
      const b = { id: newId(), type: "point", position: { x: snapv(c.x + 120), y: snapv(c.y) }, data: {} } as HubNode;
      setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), a, b]);
      setEdges((es) => [...es.map((e) => ({ ...e, selected: false })), styledEdge({ id: newId(), source: a.id, sourceHandle: "c", target: b.id, targetHandle: "c", type: "hub", selected: true, data: { ...DEFAULT_EDGE, floating: true, arrow: "end", animated: true, color: "#10b981", width: 2.5, linkType: "flow", label: "Flusso" } } as HubEdge)]);
      return;
    }
    if (build === "vdom-only") {
      // dentro il firewall selezionato, se c'è
      const ch = state.current.nodes.find((n) => n.selected && n.type === "chassis") ?? state.current.nodes.find((n) => n.selected && n.type === "vdom" && n.parentId);
      const chassisId = ch?.type === "chassis" ? ch.id : ch?.parentId;
      if (chassisId) return api.addVdom(chassisId);
      const v = { id: newId(), type: "vdom", position: { x: snapv(c.x - 95), y: snapv(c.y - 60) }, width: 190, height: 120, data: { label: "VDOM", color: "#6366f1" }, selected: true } as HubNode;
      setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), v]);
      return;
    }
    // firewall con tre VDOM e i collegamenti inter-VDOM
    const fortinet = data.vendor === "fortinet";
    const W = 660;
    const H = 230;
    const ch = { id: newId(), type: "chassis", position: { x: snapv(c.x - W / 2), y: snapv(c.y - H / 2) }, width: W, height: H, zIndex: 0, selected: true, data: { kind: fortinet ? "fortigate" : "firewall", label: fortinet ? "FortiGate" : "Firewall", sub: "", vdomLabel: fortinet ? "VDOM" : "Contesti" } } as HubNode;
    const mk = (i: number, label: string, sub: string) => ({ id: newId(), type: "vdom", parentId: ch.id, extent: "parent", position: { x: 20 + i * 210, y: 70 }, width: 190, height: 130, data: { label, sub, color: VDOM_COLORS[i] } }) as HubNode;
    const vs = [mk(0, "root", "management"), mk(1, fortinet ? "VDOM-INT" : "Interno", "LAN · DMZ"), mk(2, fortinet ? "VDOM-EXT" : "Esterno", "WAN · VPN")];
    const link = (a: HubNode, b: HubNode, label: string) => styledEdge({ id: newId(), source: a.id, sourceHandle: "r", target: b.id, targetHandle: "l", type: "hub", data: { ...DEFAULT_EDGE, floating: true, path: "straight", color: "#8b5cf6", dashed: true, linkType: "vlink", label } } as HubEdge);
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), ch, ...vs]);
    setEdges((es) => [...es, link(vs[1], vs[2], fortinet ? "npu0_vlink" : "inter-VDOM")]);
  };

  const onDrop = (e: DragEvent) => {
    const raw = e.dataTransfer.getData(MIME);
    if (!raw) return;
    e.preventDefault();
    addTemplate(JSON.parse(raw) as Template, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
  };

  /** Esportazione vettoriale generata dai dati (non dallo schermo): stessa resa su ogni sistema. */
  const exportScene = () => sceneToSvg(rf.getNodes(), rf.getEdges(), diagram.title);

  useImperativeHandle(ref, () => ({
    png: async () => {
      const { svg, width, height } = exportScene();
      return svgToPng(svg, width, height, 2);
    },
    svg: async () => svgToDataUrl(exportScene().svg),
    office: async (kind) => {
      const scene = buildOfficeScene(rf.getNodes(), rf.getEdges(), diagram.title);
      if (kind === "pptx") return (await import("./exportPptx")).sceneToPptx(scene);
      return (await import("./exportVsdx")).sceneToVsdx(scene, (svg, w, h) => svgToPng(svg, w / 4, h / 4, 4));
    },
    native: async () => ({
      content: JSON.stringify({ type: "personalhub-diagram", version: 1, title: diagram.title, nodes: clean(state.current.nodes), edges: cleanEdges(state.current.edges) }, null, 2),
      ext: "json",
      label: "Diagramma Personal Hub",
    }),
  }));

  // scorciatoie anche quando il focus è sul corpo della pagina (es. dopo aver eliminato un oggetto)
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable) return;
    if (t !== document.body && !wrapper.current?.parentElement?.contains(t)) return;
    if (document.querySelector("[role=dialog][aria-modal=true]")) return;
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
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const edgeCtx = useMemo(
    () => ({
      record,
      setEdgePoints: (id: string, points: { x: number; y: number }[] | undefined) => setEdges((es) => es.map((e) => (e.id === id ? styledEdge({ ...e, data: { ...DEFAULT_EDGE, ...e.data, points } }) : e))),
    }),
    [record],
  );

  return (
    <EditorCtx.Provider value={edgeCtx}>
    <div
      className="flex min-h-0 flex-1"
    >
      <Palette onAdd={(tpl) => addTemplate(tpl)} projectId={diagram.projectId} />
      <div
        ref={wrapper}
        tabIndex={-1}
        /* il foglio prende il focus al clic: le scorciatoie (Ctrl+Z, Canc…) funzionano anche dopo aver modificato un'etichetta */
        onMouseDown={(e) => {
          const t = e.target as HTMLElement;
          if (!t.closest("input,textarea,select,button,[contenteditable=true]")) wrapper.current?.focus({ preventScroll: true });
        }}
        className={clsx("hub-flow relative min-w-0 flex-1 outline-none", dark && "dark-flow")}
        onDragEnter={(e) => e.preventDefault()}
        onDragOver={(e) => {
          // sempre consentito: alcuni WebView non espongono i tipi durante il trascinamento
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }} onDrop={onDrop}>
        <ReactFlow<HubNode, HubEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectEnd={onConnectEnd}
          connectionRadius={28}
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
                if (n.id === node.id || n.selected || n.parentId) continue;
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
    </EditorCtx.Provider>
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

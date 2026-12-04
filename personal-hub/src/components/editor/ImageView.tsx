/** Immagine negli appunti, come in Word: dimensione con le maniglie, allineamento, bordo, angoli, ombra e modifica. */
import clsx from "clsx";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { AlignCenter, AlignLeft, AlignRight, Crop, Maximize2, Square, SquareDashed, Sun, Trash2 } from "lucide-react";
import { createContext, lazy, Suspense, useContext, useRef, useState } from "react";
import { asHubError, backend } from "../../lib/backend";
import { fileToBase64 } from "../../lib/files";
import { toast } from "../../store/ui";
import { Menu } from "../ui";

const ImageEditor = lazy(() => import("./ImageEditor"));

/** L'elemento a cui appartengono i file salvati (la pagina degli appunti). */
export const OwnerContext = createContext<string>("");

export const BORDER_WIDTHS: Record<string, number> = { none: 0, thin: 1, medium: 3, thick: 6 };
const BORDER_COLORS = ["#111827", "#6b7280", "#d1d5db", "#ffffff", "#dc2626", "#ea580c", "#16a34a", "#2563eb", "#7c3aed"];

export interface ImageAttrs {
  src: string | null;
  alt?: string | null;
  width?: number | string | null;
  align?: "left" | "center" | "right" | null;
  border?: keyof typeof BORDER_WIDTHS | null;
  borderColor?: string | null;
  radius?: number | null;
  shadow?: boolean | null;
}

export function imageStyle(a: ImageAttrs): React.CSSProperties {
  const bw = BORDER_WIDTHS[a.border ?? "none"] ?? 0;
  return {
    border: bw ? `${bw}px solid ${a.borderColor || "#111827"}` : undefined,
    borderRadius: a.radius ?? 8,
    boxShadow: a.shadow ? "0 10px 30px -10px rgba(0,0,0,.35), 0 2px 6px rgba(0,0,0,.12)" : undefined,
  };
}

const widthCss = (w: ImageAttrs["width"]) => (w == null || w === "" ? undefined : typeof w === "number" ? `${w}px` : String(w));

function Btn({ title, active, onClick, children, danger }: { title: string; active?: boolean; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={clsx("flex h-7 min-w-7 items-center justify-center rounded px-1 text-[11.5px]", active ? "bg-accent-soft text-accent" : danger ? "text-red-600 hover:bg-hover" : "text-muted hover:bg-hover hover:text-text")}
    >
      {children}
    </button>
  );
}

export function ImageView({ node, updateAttributes, selected, editor, deleteNode }: ReactNodeViewProps) {
  const a = node.attrs as ImageAttrs;
  const owner = useContext(OwnerContext);
  const box = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const editable = editor.isEditable;
  const url = a.src ? (a.src.startsWith("data:") ? a.src : backend().assetUrl(a.src)) : "";
  const align = a.align ?? "left";

  /** Maniglie: la nuova larghezza è proporzionale allo spostamento, quindi funziona anche con lo zoom. */
  const startResize = (e: React.PointerEvent, side: 1 | -1) => {
    e.preventDefault();
    e.stopPropagation();
    const el = box.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const startW = el.offsetWidth;
    const parentW = (el.parentElement?.offsetWidth ?? startW) || startW;
    const x0 = e.clientX;
    // con l'immagine centrata si allarga da entrambi i lati
    const factor = align === "center" ? 2 : 1;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) * side * factor;
      const w = Math.round(Math.max(40, Math.min(parentW, startW * ((rect.width + dx) / rect.width))));
      el.style.width = `${w}px`;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      updateAttributes({ width: el.offsetWidth >= parentW - 1 ? "100%" : el.offsetWidth });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const saveEdited = async (blob: Blob) => {
    setBusy(true);
    try {
      const ext = blob.type === "image/jpeg" ? "jpg" : "png";
      const base = (a.src ?? "immagine").split("/").pop()!.replace(/\.[^.]+$/, "").replace(/-\d{10,}$/, "");
      const ref = await backend().saveImage(owner || "appunti", `${base}-modificata.${ext}`, await fileToBase64(blob), blob.type);
      updateAttributes({ src: ref });
      setEditing(false);
      toast("success", "Immagine modificata");
    } catch (e) {
      toast("error", asHubError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <NodeViewWrapper className="hub-image my-3 flex" style={{ justifyContent: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start" }} data-align={align}>
      <div ref={box} className={clsx("relative max-w-full", selected && editable && "outline outline-2 outline-offset-2 outline-[var(--accent)]")} style={{ width: widthCss(a.width), borderRadius: a.radius ?? 8 }} data-drag-handle>
        {url ? <img src={url} alt={a.alt ?? ""} draggable={false} className="block h-auto w-full max-w-full" style={imageStyle(a)} /> : <div className="rounded-lg bg-panel-2 p-6 text-center text-[12px] text-faint">Immagine mancante</div>}

        {selected && editable && (
          <>
            {([
              ["-left-1.5 -top-1.5 cursor-nwse-resize", -1],
              ["-right-1.5 -top-1.5 cursor-nesw-resize", 1],
              ["-left-1.5 -bottom-1.5 cursor-nesw-resize", -1],
              ["-right-1.5 -bottom-1.5 cursor-nwse-resize", 1],
            ] as const).map(([pos, side], i) => (
              <span key={i} role="presentation" data-image-handle={i} onPointerDown={(e) => startResize(e, side)} className={clsx("absolute z-10 h-3 w-3 rounded-[3px] border-2 border-white bg-[var(--accent)] shadow", pos)} />
            ))}
            <div role="toolbar" aria-label="Immagine" contentEditable={false} className="absolute left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-lg border border-line bg-panel px-1 py-0.5 shadow-lg">
              {[25, 50, 75, 100].map((p) => (
                <Btn key={p} title={`Larghezza ${p}%`} active={a.width === `${p}%`} onClick={() => updateAttributes({ width: `${p}%` })}>
                  {p}%
                </Btn>
              ))}
              <Btn title="Dimensione originale" active={a.width == null} onClick={() => updateAttributes({ width: null })}>
                <Maximize2 size={13} />
              </Btn>
              <span className="mx-0.5 h-4 w-px bg-line" />
              <Btn title="Allinea a sinistra" active={align === "left"} onClick={() => updateAttributes({ align: "left" })}>
                <AlignLeft size={13} />
              </Btn>
              <Btn title="Centra" active={align === "center"} onClick={() => updateAttributes({ align: "center" })}>
                <AlignCenter size={13} />
              </Btn>
              <Btn title="Allinea a destra" active={align === "right"} onClick={() => updateAttributes({ align: "right" })}>
                <AlignRight size={13} />
              </Btn>
              <span className="mx-0.5 h-4 w-px bg-line" />
              <Menu
                width={210}
                trigger={(open) => (
                  <Btn title="Bordo" active={(a.border ?? "none") !== "none"} onClick={open}>
                    <Square size={13} />
                  </Btn>
                )}
              >
                {(close) => (
                  <div className="p-1.5" onMouseDown={(e) => e.preventDefault()}>
                    <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Spessore</div>
                    <div className="mb-2 grid grid-cols-4 gap-1">
                      {(["none", "thin", "medium", "thick"] as const).map((b) => (
                        <button key={b} type="button" aria-label={`Bordo ${b}`} onClick={() => updateAttributes({ border: b })} className={clsx("flex h-8 items-center justify-center rounded border text-[11px]", (a.border ?? "none") === b ? "border-accent bg-accent-soft" : "border-line hover:bg-hover")}>
                          {b === "none" ? "No" : <span className="w-6 bg-current" style={{ height: BORDER_WIDTHS[b] }} />}
                        </button>
                      ))}
                    </div>
                    <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Colore</div>
                    <div className="grid grid-cols-9 gap-1">
                      {BORDER_COLORS.map((c) => (
                        <button key={c} type="button" aria-label={`Colore bordo ${c}`} onClick={() => (updateAttributes({ borderColor: c, border: (a.border ?? "none") === "none" ? "thin" : a.border }), close())} className={clsx("h-5 w-5 rounded-full border border-black/15", a.borderColor === c && "ring-2 ring-accent ring-offset-1")} style={{ background: c }} />
                      ))}
                    </div>
                  </div>
                )}
              </Menu>
              <Btn title={(a.radius ?? 8) === 0 ? "Angoli arrotondati" : (a.radius ?? 8) === 8 ? "Angoli molto arrotondati" : "Angoli squadrati"} active={(a.radius ?? 8) > 0} onClick={() => updateAttributes({ radius: (a.radius ?? 8) === 0 ? 8 : (a.radius ?? 8) === 8 ? 20 : 0 })}>
                <SquareDashed size={13} />
              </Btn>
              <Btn title="Ombra" active={!!a.shadow} onClick={() => updateAttributes({ shadow: !a.shadow })}>
                <Sun size={13} />
              </Btn>
              <span className="mx-0.5 h-4 w-px bg-line" />
              <Btn title="Modifica: ritaglia, disegna, ruota…" onClick={() => setEditing(true)}>
                <Crop size={13} />
                <span className="ml-1">Modifica</span>
              </Btn>
              <Btn title="Elimina immagine" danger onClick={() => deleteNode()}>
                <Trash2 size={13} />
              </Btn>
            </div>
          </>
        )}
      </div>
      {editing && url && (
        <Suspense fallback={null}>
          <ImageEditor src={url} busy={busy} onClose={() => setEditing(false)} onSave={saveEdited} />
        </Suspense>
      )}
    </NodeViewWrapper>
  );
}

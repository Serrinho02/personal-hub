/**
 * Editor di immagini: ritaglia, disegna a mano libera, evidenzia, rettangoli, frecce, testo,
 * oscura (pixel) per nascondere dati sensibili, ruota e rifletti. Salva una nuova immagine:
 * l'originale resta nella cartella degli allegati.
 */
import clsx from "clsx";
import { ArrowUpRight, Check, Crop, EyeOff, FlipHorizontal2, FlipVertical2, Highlighter, Loader2, MousePointer2, PenLine, Redo2, RotateCcw, RotateCw, Square, Type, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Tool = "none" | "crop" | "pen" | "marker" | "rect" | "arrow" | "text" | "blur";
type Pt = { x: number; y: number };

const COLORS = ["#e11d48", "#f97316", "#facc15", "#22c55e", "#0ea5e9", "#6366f1", "#111827", "#ffffff"];
const SIZES = [1, 2, 4];

const TOOLS: { id: Tool; label: string; icon: ReactNode; key: string }[] = [
  { id: "none", label: "Nessuno strumento", icon: <MousePointer2 size={16} />, key: "V" },
  { id: "crop", label: "Ritaglia: trascina l'area da tenere", icon: <Crop size={16} />, key: "C" },
  { id: "pen", label: "Penna", icon: <PenLine size={16} />, key: "P" },
  { id: "marker", label: "Evidenziatore", icon: <Highlighter size={16} />, key: "H" },
  { id: "rect", label: "Rettangolo", icon: <Square size={16} />, key: "R" },
  { id: "arrow", label: "Freccia", icon: <ArrowUpRight size={16} />, key: "A" },
  { id: "text", label: "Testo: clic dove scrivere", icon: <Type size={16} />, key: "T" },
  { id: "blur", label: "Oscura: nasconde un'area (password, IP, nomi)", icon: <EyeOff size={16} />, key: "O" },
];

function cloneCanvas(c: HTMLCanvasElement) {
  const n = document.createElement("canvas");
  n.width = c.width;
  n.height = c.height;
  n.getContext("2d")!.drawImage(c, 0, 0);
  return n;
}

function normRect(a: Pt, b: Pt) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

function drawArrow(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, w: number) {
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  const head = Math.max(10, w * 4);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x - Math.cos(ang) * head * 0.6, b.y - Math.sin(ang) * head * 0.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(b.x - head * Math.cos(ang - Math.PI / 7), b.y - head * Math.sin(ang - Math.PI / 7));
  ctx.lineTo(b.x - head * Math.cos(ang + Math.PI / 7), b.y - head * Math.sin(ang + Math.PI / 7));
  ctx.closePath();
  ctx.fill();
}

function pixelate(ctx: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number }, block: number) {
  const x = Math.max(0, Math.floor(r.x)),
    y = Math.max(0, Math.floor(r.y));
  const w = Math.min(ctx.canvas.width - x, Math.ceil(r.w)),
    h = Math.min(ctx.canvas.height - y, Math.ceil(r.h));
  if (w < 1 || h < 1) return;
  const img = ctx.getImageData(x, y, w, h);
  const d = img.data;
  for (let by = 0; by < h; by += block)
    for (let bx = 0; bx < w; bx += block) {
      let rr = 0,
        g = 0,
        b = 0,
        n = 0;
      for (let yy = by; yy < Math.min(by + block, h); yy++)
        for (let xx = bx; xx < Math.min(bx + block, w); xx++) {
          const i = (yy * w + xx) * 4;
          rr += d[i];
          g += d[i + 1];
          b += d[i + 2];
          n++;
        }
      for (let yy = by; yy < Math.min(by + block, h); yy++)
        for (let xx = bx; xx < Math.min(bx + block, w); xx++) {
          const i = (yy * w + xx) * 4;
          d[i] = rr / n;
          d[i + 1] = g / n;
          d[i + 2] = b / n;
          d[i + 3] = 255;
        }
    }
  ctx.putImageData(img, x, y);
}

export default function ImageEditor({ src, onSave, onClose, busy }: { src: string; onSave: (blob: Blob) => void; onClose: () => void; busy?: boolean }) {
  const view = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [cur, setCur] = useState<HTMLCanvasElement | null>(null);
  const [mime, setMime] = useState("image/png");
  const [error, setError] = useState<string | null>(null);
  const hist = useRef<{ past: HTMLCanvasElement[]; future: HTMLCanvasElement[] }>({ past: [], future: [] });
  const [, bump] = useState(0);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(1);
  const [crop, setCrop] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [text, setText] = useState<{ at: Pt; screen: Pt; value: string } | null>(null);
  const drag = useRef<{ start: Pt; points: Pt[] } | null>(null);

  // caricamento: fetch → bitmap, così il canvas non è "contaminato" ed è esportabile
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const blob = await (await fetch(src)).blob();
        const bmp = await createImageBitmap(blob);
        if (!alive) return;
        const c = document.createElement("canvas");
        c.width = bmp.width;
        c.height = bmp.height;
        c.getContext("2d")!.drawImage(bmp, 0, 0);
        setMime(blob.type === "image/jpeg" ? "image/jpeg" : "image/png");
        setCur(c);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [src]);

  // disegno del canvas visibile
  useEffect(() => {
    if (!cur || !view.current || !overlay.current) return;
    for (const c of [view.current, overlay.current]) {
      c.width = cur.width;
      c.height = cur.height;
    }
    view.current.getContext("2d")!.drawImage(cur, 0, 0);
  }, [cur]);

  const base = cur ? Math.max(cur.width, cur.height) / 400 : 1;
  const lineW = Math.max(2, base * 2 * SIZES[size]);

  const commit = useCallback(
    (next: HTMLCanvasElement) => {
      if (cur) hist.current.past.push(cur);
      if (hist.current.past.length > 40) hist.current.past.shift();
      hist.current.future = [];
      setCur(next);
      bump((x) => x + 1);
    },
    [cur],
  );
  const undo = useCallback(() => {
    const prev = hist.current.past.pop();
    if (!prev || !cur) return;
    hist.current.future.push(cur);
    setCur(prev);
    setCrop(null);
    bump((x) => x + 1);
  }, [cur]);
  const redo = useCallback(() => {
    const next = hist.current.future.pop();
    if (!next || !cur) return;
    hist.current.past.push(cur);
    setCur(next);
    bump((x) => x + 1);
  }, [cur]);

  const toImage = (e: { clientX: number; clientY: number }): Pt => {
    const r = view.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * cur!.width, y: ((e.clientY - r.top) / r.height) * cur!.height };
  };

  const clearOverlay = () => {
    const o = overlay.current;
    if (o) o.getContext("2d")!.clearRect(0, 0, o.width, o.height);
  };

  const style = (ctx: CanvasRenderingContext2D, t: Tool) => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.globalAlpha = t === "marker" ? 0.35 : 1;
    ctx.lineWidth = t === "marker" ? lineW * 5 : lineW;
    ctx.globalCompositeOperation = t === "marker" ? "multiply" : "source-over";
  };

  const preview = (a: Pt, b: Pt, pts: Pt[]) => {
    const o = overlay.current;
    if (!o) return;
    const ctx = o.getContext("2d")!;
    ctx.clearRect(0, 0, o.width, o.height);
    ctx.save();
    if (tool === "crop" || tool === "blur") {
      const r = normRect(a, b);
      ctx.fillStyle = "rgba(0,0,0,.45)";
      if (tool === "crop") {
        ctx.fillRect(0, 0, o.width, o.height);
        ctx.clearRect(r.x, r.y, r.w, r.h);
      }
      ctx.setLineDash([base * 6, base * 4]);
      ctx.lineWidth = Math.max(1.5, base * 1.5);
      ctx.strokeStyle = "#fff";
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    } else {
      style(ctx, tool);
      if (tool === "marker") ctx.globalCompositeOperation = "source-over";
      if (tool === "pen" || tool === "marker") {
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
      } else if (tool === "rect") {
        const r = normRect(a, b);
        ctx.strokeRect(r.x, r.y, r.w, r.h);
      } else if (tool === "arrow") drawArrow(ctx, a, b, lineW);
    }
    ctx.restore();
  };

  const onDown = (e: React.PointerEvent) => {
    if (!cur || tool === "none" || e.button !== 0) return;
    const p = toImage(e);
    if (tool === "text") {
      // niente focus al canvas: altrimenti la casella di testo perde subito il focus
      e.preventDefault();
      if (text) return commitText();
      const r = view.current!.getBoundingClientRect();
      setText({ at: p, screen: { x: e.clientX - r.left, y: e.clientY - r.top }, value: "" });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: p, points: [p] };
    if (tool === "crop") setCrop(null);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const p = toImage(e);
    drag.current.points.push(p);
    preview(drag.current.start, p, drag.current.points);
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !cur) return;
    const end = toImage(e);
    const r = normRect(d.start, end);
    if (tool === "crop") {
      if (r.w > 4 && r.h > 4) setCrop(r);
      else clearOverlay();
      return;
    }
    clearOverlay();
    const next = cloneCanvas(cur);
    const ctx = next.getContext("2d")!;
    if (tool === "blur") {
      if (r.w > 2 && r.h > 2) pixelate(ctx, r, Math.max(8, Math.round(base * 6)));
      else return;
    } else {
      style(ctx, tool);
      if (tool === "pen" || tool === "marker") {
        ctx.beginPath();
        d.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        if (d.points.length === 1) ctx.lineTo(d.start.x + 0.1, d.start.y);
        ctx.stroke();
      } else if (tool === "rect") {
        if (r.w < 2 || r.h < 2) return;
        ctx.strokeRect(r.x, r.y, r.w, r.h);
      } else if (tool === "arrow") {
        if (Math.hypot(end.x - d.start.x, end.y - d.start.y) < 4) return;
        drawArrow(ctx, d.start, end, lineW);
      }
    }
    commit(next);
  };

  const applyCrop = useCallback(() => {
    if (!crop || !cur) return;
    const n = document.createElement("canvas");
    n.width = Math.round(crop.w);
    n.height = Math.round(crop.h);
    n.getContext("2d")!.drawImage(cur, Math.round(crop.x), Math.round(crop.y), n.width, n.height, 0, 0, n.width, n.height);
    setCrop(null);
    clearOverlay();
    commit(n);
  }, [crop, cur, commit]);

  const commitText = () => {
    if (!text || !cur) return setText(null);
    const value = text.value.trim();
    setText(null);
    if (!value) return;
    const next = cloneCanvas(cur);
    const ctx = next.getContext("2d")!;
    const fs = Math.max(14, base * 9 * SIZES[size]);
    ctx.font = `600 ${fs}px "Segoe UI", Inter, Arial, sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillStyle = color;
    // contorno chiaro/scuro per leggerlo su qualsiasi sfondo
    ctx.lineWidth = Math.max(2, fs / 7);
    ctx.strokeStyle = color === "#ffffff" || color === "#facc15" ? "rgba(0,0,0,.6)" : "rgba(255,255,255,.85)";
    value.split("\n").forEach((line, i) => {
      ctx.strokeText(line, text.at.x, text.at.y + i * fs * 1.2);
      ctx.fillText(line, text.at.x, text.at.y + i * fs * 1.2);
    });
    commit(next);
  };

  const transform = (kind: "rl" | "rr" | "fh" | "fv") => {
    if (!cur) return;
    const n = document.createElement("canvas");
    const rot = kind === "rl" || kind === "rr";
    n.width = rot ? cur.height : cur.width;
    n.height = rot ? cur.width : cur.height;
    const ctx = n.getContext("2d")!;
    if (kind === "rr") (ctx.translate(n.width, 0), ctx.rotate(Math.PI / 2));
    else if (kind === "rl") (ctx.translate(0, n.height), ctx.rotate(-Math.PI / 2));
    else if (kind === "fh") (ctx.translate(n.width, 0), ctx.scale(-1, 1));
    else (ctx.translate(0, n.height), ctx.scale(1, -1));
    ctx.drawImage(cur, 0, 0);
    setCrop(null);
    commit(n);
  };

  const save = () => {
    if (!cur) return;
    cur.toBlob((b) => b && onSave(b), mime, 0.92);
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (text) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        if (crop) (setCrop(null), clearOverlay());
        else onClose();
        return;
      }
      if (e.key === "Enter" && crop) return (e.preventDefault(), applyCrop());
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") return (e.preventDefault(), e.shiftKey ? redo() : undo());
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") return (e.preventDefault(), redo());
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") return (e.preventDefault(), save());
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const t = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (t) setTool(t.id);
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }); // ricrea ogni render: usa sempre lo stato aggiornato

  const btn = (active: boolean) => clsx("flex h-9 w-9 items-center justify-center rounded-lg", active ? "bg-accent text-white" : "text-muted hover:bg-hover hover:text-text");

  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col bg-black/70 backdrop-blur-sm" role="dialog" aria-label="Modifica immagine">
      <div className="flex flex-wrap items-center gap-1 border-b border-white/10 bg-panel px-3 py-2">
        <div className="mr-2 text-[14px] font-semibold">Modifica immagine</div>
        {TOOLS.map((t) => (
          <button key={t.id} type="button" title={`${t.label} (${t.key})`} aria-label={t.label} aria-pressed={tool === t.id} onClick={() => (setTool(t.id), setCrop(null), clearOverlay())} className={btn(tool === t.id)}>
            {t.icon}
          </button>
        ))}
        <span className="mx-1 h-6 w-px bg-line" />
        {COLORS.map((c) => (
          <button key={c} type="button" aria-label={`Colore ${c}`} title="Colore" onClick={() => setColor(c)} className={clsx("h-6 w-6 rounded-full border border-black/20", color === c && "ring-2 ring-accent ring-offset-2 ring-offset-[var(--panel)]")} style={{ background: c }} />
        ))}
        <span className="mx-1 h-6 w-px bg-line" />
        {SIZES.map((s, i) => (
          <button key={s} type="button" title={["Sottile", "Medio", "Spesso"][i]} aria-label={`Spessore ${["sottile", "medio", "spesso"][i]}`} onClick={() => setSize(i)} className={clsx("flex h-9 w-9 items-center justify-center rounded-lg", size === i ? "bg-accent-soft" : "hover:bg-hover")}>
            <span className="rounded-full bg-current" style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
          </button>
        ))}
        <span className="mx-1 h-6 w-px bg-line" />
        <button type="button" title="Ruota a sinistra" aria-label="Ruota a sinistra" onClick={() => transform("rl")} className={btn(false)}>
          <RotateCcw size={16} />
        </button>
        <button type="button" title="Ruota a destra" aria-label="Ruota a destra" onClick={() => transform("rr")} className={btn(false)}>
          <RotateCw size={16} />
        </button>
        <button type="button" title="Rifletti orizzontalmente" aria-label="Rifletti orizzontalmente" onClick={() => transform("fh")} className={btn(false)}>
          <FlipHorizontal2 size={16} />
        </button>
        <button type="button" title="Rifletti verticalmente" aria-label="Rifletti verticalmente" onClick={() => transform("fv")} className={btn(false)}>
          <FlipVertical2 size={16} />
        </button>
        <span className="mx-1 h-6 w-px bg-line" />
        <button type="button" title="Annulla (Ctrl+Z)" aria-label="Annulla" disabled={!hist.current.past.length} onClick={undo} className={clsx(btn(false), "disabled:opacity-30")}>
          <Undo2 size={16} />
        </button>
        <button type="button" title="Ripeti (Ctrl+Y)" aria-label="Ripeti" disabled={!hist.current.future.length} onClick={redo} className={clsx(btn(false), "disabled:opacity-30")}>
          <Redo2 size={16} />
        </button>
        <div className="flex-1" />
        {cur && <span className="mr-2 text-[11.5px] tabular-nums text-faint">{cur.width} × {cur.height}</span>}
        <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-[13px] text-muted hover:bg-hover">
          Annulla
        </button>
        <button type="button" onClick={save} disabled={!cur || busy || !hist.current.past.length} className="flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-semibold text-white disabled:opacity-40">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />} Salva
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-6" onMouseDown={(e) => e.target === e.currentTarget && !text && onClose()}>
        {error ? (
          <div className="rounded-xl bg-panel p-4 text-[13px] text-red-600">Impossibile aprire l'immagine: {error}</div>
        ) : !cur ? (
          <Loader2 className="animate-spin text-white" />
        ) : (
          <div className="relative max-h-full max-w-full" style={{ aspectRatio: `${cur.width} / ${cur.height}` }}>
            <canvas ref={view} className="block max-h-[calc(100vh-120px)] max-w-full bg-[repeating-conic-gradient(#ddd_0_25%,#fff_0_50%)] bg-[length:16px_16px] shadow-2xl" />
            <canvas
              ref={overlay}
              aria-label="Area di disegno"
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              className="absolute inset-0 h-full w-full"
              style={{ cursor: tool === "none" ? "default" : tool === "text" ? "text" : "crosshair", touchAction: "none" }}
            />
            {crop && (
              <div className="absolute flex gap-1.5" style={{ left: `${((crop.x + crop.w) / cur.width) * 100}%`, top: `${((crop.y + crop.h) / cur.height) * 100}%`, transform: "translate(-100%, 8px)" }}>
                <button type="button" onClick={() => (setCrop(null), clearOverlay())} className="flex h-8 items-center gap-1 rounded-lg bg-panel px-2.5 text-[12.5px] shadow-lg">
                  <X size={13} /> Annulla
                </button>
                <button type="button" onClick={applyCrop} className="flex h-8 items-center gap-1 rounded-lg bg-accent px-2.5 text-[12.5px] font-semibold text-white shadow-lg">
                  <Crop size={13} /> Ritaglia
                </button>
              </div>
            )}
            {text && (
              <textarea
                autoFocus
                aria-label="Testo sull'immagine"
                value={text.value}
                onChange={(e) => setText({ ...text, value: e.target.value })}
                onBlur={commitText}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Escape") setText(null);
                  else if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), commitText());
                }}
                rows={1}
                placeholder="Scrivi… (Invio)"
                className="absolute min-w-40 resize-none rounded border border-accent bg-white/90 px-1 text-[15px] font-semibold outline-none"
                style={{ left: text.screen.x, top: text.screen.y, color }}
              />
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

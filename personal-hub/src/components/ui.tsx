import clsx from "clsx";
import { Check, X } from "lucide-react";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";

type Variant = "primary" | "secondary" | "ghost" | "danger";

export function Button({ variant = "secondary", size = "md", className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" }) {
  return (
    <button
      type="button"
      {...props}
      className={clsx(
        "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap",
        size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[13px]",
        variant === "primary" && "bg-accent text-white hover:opacity-90",
        variant === "secondary" && "border border-line bg-panel hover:bg-hover",
        variant === "ghost" && "hover:bg-hover text-muted hover:text-text",
        variant === "danger" && "bg-danger text-white hover:opacity-90",
        className,
      )}
    />
  );
}

export function IconButton({ className, title, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      {...props}
      className={clsx("inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-text transition-colors disabled:opacity-40", className)}
    />
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> }) {
  return (
    <input
      {...props}
      className={clsx(
        "h-8 rounded-md border border-line bg-panel px-2.5 text-[13px] outline-none placeholder:text-faint focus:border-accent focus:ring-2 focus:ring-accent/20",
        !/(^|\s)w-/.test(className ?? "") && "w-full",
        className,
      )}
    />
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: React.Ref<HTMLTextAreaElement> }) {
  return (
    <textarea
      {...props}
      className={clsx(
        "w-full rounded-md border border-line bg-panel px-2.5 py-2 text-[13px] leading-relaxed outline-none placeholder:text-faint focus:border-accent focus:ring-2 focus:ring-accent/20 resize-y",
        className,
      )}
    />
  );
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={clsx("h-8 rounded-md border border-line bg-panel px-2 text-[13px] outline-none focus:border-accent", !/(^|\s)w-/.test(className ?? "") && "w-full", className)}
    >
      {children}
    </select>
  );
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    // un gruppo, non un <label>: con più pulsanti dentro, un clic sull'intestazione premerebbe il primo
    <div role="group" aria-label={label} className={clsx("flex flex-col gap-1", className)}>
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-faint">{hint}</span>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className={clsx("flex items-center justify-between gap-3 py-1.5", disabled && "opacity-50")}>
      <span className="text-[13px]">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx("relative h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-accent" : "bg-line")}
      >
        <span className={clsx("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", checked ? "left-[18px]" : "left-0.5")} />
      </button>
    </label>
  );
}

export const PRIORITY_COLORS = ["var(--faint)", "#64748b", "#3b82f6", "#f97316", "#ef4444"];

export function TaskCheck({ done, priority, onToggle, size = 18 }: { done: boolean; priority: number; onToggle: () => void; size?: number }) {
  const color = PRIORITY_COLORS[priority] ?? PRIORITY_COLORS[0];
  return (
    <button
      type="button"
      aria-label={done ? "Segna come da fare" : "Completa"}
      title={done ? "Segna come da fare" : "Completa"}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      style={{ width: size, height: size, borderColor: done ? "var(--ok)" : color, background: done ? "var(--ok)" : priority >= 3 ? `color-mix(in srgb, ${color} 12%, transparent)` : undefined }}
      className="group/check flex shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors hover:brightness-110"
    >
      <Check size={size - 6} strokeWidth={3} className={clsx("transition-opacity", done ? "text-white opacity-100" : "opacity-0 group-hover/check:opacity-60")} style={{ color: done ? "white" : color }} />
    </button>
  );
}

export function Badge({ children, color, className, title }: { children: ReactNode; color?: string; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={clsx("inline-flex h-5 items-center gap-1 rounded px-1.5 text-[11px] font-medium whitespace-nowrap", !color && "bg-panel-2 text-muted", className)}
      style={color ? { color, background: `color-mix(in srgb, ${color} 13%, transparent)` } : undefined}
    >
      {children}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-panel-2 px-1 py-px font-sans text-[10px] text-muted">{children}</kbd>;
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      {icon && <div className="text-faint">{icon}</div>}
      <div className="text-[13px] font-medium">{title}</div>
      {text && <div className="max-w-sm text-[12px] text-muted">{text}</div>}
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children, width = 520, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: number; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-[10vh]" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="anim-fade flex max-h-[80vh] flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-2xl" style={{ width }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <IconButton title="Chiudi" onClick={onClose}>
            <X size={16} />
          </IconButton>
        </div>
        <div className="overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Menu a comparsa ancorato al pulsante che lo apre. */
export function Menu({ trigger, children, align = "left", width = 220 }: { trigger: (open: () => void) => ReactNode; children: (close: () => void) => ReactNode; align?: "left" | "right"; width?: number }) {
  const [pos, setPos] = useState<{ x: number; y: number; up?: boolean } | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const close = () => setPos(null);
  const open = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const x = align === "right" ? Math.max(8, r.right - width) : Math.min(r.left, window.innerWidth - width - 8);
    // vicino al fondo dello schermo (es. barre di azioni in basso) si apre verso l'alto
    const up = r.bottom > window.innerHeight * 0.62;
    setPos(up ? { x, y: window.innerHeight - r.top + 4, up } : { x, y: r.bottom + 4 });
  };
  useEffect(() => {
    if (!pos) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [pos]);
  return (
    <>
      <span ref={ref} className="inline-flex" onClick={(e) => e.stopPropagation()}>
        {trigger(open)}
      </span>
      {pos &&
        createPortal(
          <div className="fixed inset-0 z-50" onMouseDown={close}>
            <div
              className="anim-fade absolute max-h-[70vh] overflow-y-auto rounded-lg border border-line bg-panel p-1 shadow-xl"
              style={pos.up ? { left: pos.x, bottom: pos.y, width } : { left: pos.x, top: Math.min(pos.y, window.innerHeight - 40), width }}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              {children(close)}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export function MenuItem({ icon, children, onClick, danger, hint }: { icon?: ReactNode; children: ReactNode; onClick: () => void; danger?: boolean; hint?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-hover", danger && "text-danger")}
    >
      {icon && <span className="text-muted">{icon}</span>}
      <span className="flex-1">{children}</span>
      {hint && <span className="text-[11px] text-faint">{hint}</span>}
    </button>
  );
}

export function SectionTitle({ children, count, action, tone }: { children: ReactNode; count?: number; action?: ReactNode; tone?: "danger" | "warn" }) {
  return (
    <div className="mb-1.5 flex items-center gap-2 px-1">
      <h3 className={clsx("text-[12px] font-semibold uppercase tracking-wide", tone === "danger" ? "text-danger" : tone === "warn" ? "text-warn" : "text-muted")}>{children}</h3>
      {count !== undefined && <span className="text-[11px] text-faint tabular">{count}</span>}
      <div className="flex-1" />
      {action}
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx("rounded-xl border border-line bg-panel", className)}>{children}</div>;
}

export function Progress({ value, color }: { value: number; color?: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-panel-2">
      <div className="h-full rounded-full transition-all" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color ?? "var(--accent)" }} />
    </div>
  );
}

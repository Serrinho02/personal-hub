import clsx from "clsx";
import { CornerDownLeft, Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { formatWhen } from "../core/dates";
import { parseCapture, parsedDue, type ParsedCapture } from "../core/parser";
import { describeRecurrence } from "../core/recurrence";
import type { Task } from "../core/types";
import { useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { useParseContext } from "./hooks";

const TOKEN_COLORS: Record<string, string> = {
  date: "#f59e0b",
  time: "#f59e0b",
  recurrence: "#8b5cf6",
  priority: "#ef4444",
  project: "#6366f1",
  category: "#6366f1",
  person: "#0ea5e9",
  tag: "#0d9488",
  estimate: "#64748b",
  reminder: "#ec4899",
};

export function taskFromParsed(p: ParsedCapture, defaults: Partial<Task> = {}): Partial<Task> {
  const due = parsedDue(p) ?? defaults.due;
  return {
    ...defaults,
    title: p.title,
    due,
    priority: p.priority ?? defaults.priority ?? 0,
    projectId: p.projectId ?? defaults.projectId,
    categoryId: p.categoryId ?? defaults.categoryId,
    people: p.people,
    tags: p.tags,
    estimate: p.estimate,
    recurrence: p.recurrence,
    reminders: p.remind && due ? [{ id: crypto.randomUUID().slice(0, 8), offsetMin: 0 }] : [],
  };
}

export function ParsedPreview({ parsed, mode }: { parsed: ParsedCapture; mode: "task" | "inbox" }) {
  const due = parsedDue(parsed);
  const chips: { label: string; color: string }[] = [];
  if (due) chips.push({ label: (parsed.deadline ? "Entro " : "") + formatWhen(due), color: TOKEN_COLORS.date });
  if (parsed.recurrence) chips.push({ label: describeRecurrence(parsed.recurrence), color: TOKEN_COLORS.recurrence });
  for (const t of parsed.tokens) if (!["date", "time", "recurrence"].includes(t.kind)) chips.push({ label: t.label, color: TOKEN_COLORS[t.kind] });
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11.5px]">
      {mode === "inbox" && <span className="mr-1 font-medium text-muted">Appunto</span>}
      {parsed.title && <span className="mr-1 max-w-[260px] truncate text-text">«{parsed.title}»</span>}
      {chips.map((c, i) => (
        <span key={i} className="rounded px-1.5 py-px font-medium" style={{ color: c.color, background: `color-mix(in srgb, ${c.color} 13%, transparent)` }}>
          {c.label}
        </span>
      ))}
    </div>
  );
}

/** Campo unico per creare attività: Invio aggiunge, il testo viene interpretato (date, ore, !priorità, #progetto). */
export function QuickAdd({
  defaults,
  placeholder = "Cosa devi fare?  es. «chiamare Marco domani alle 10 !alta #OBM»",
  autoFocus,
  onCreated,
  className,
  big,
  inputRef: externalRef,
}: {
  defaults?: Partial<Task>;
  placeholder?: string;
  autoFocus?: boolean;
  onCreated?: (t: Task) => void;
  className?: string;
  big?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const ctx = useParseContext();
  const addTask = useHub((s) => s.addTask);
  const openEditor = useUi((s) => s.openEditor);
  const ownRef = useRef<HTMLInputElement>(null);
  const inputRef = externalRef ?? ownRef;
  const parsed = useMemo(() => (text.trim() ? parseCapture(text, { ...ctx, today: new Date() }) : null), [text, ctx]);

  const submit = async () => {
    if (!parsed || busy) return;
    if (!parsed.title) {
      toast("warning", "Scrivi anche cosa devi fare");
      return;
    }
    setBusy(true);
    try {
      const t = await addTask(taskFromParsed(parsed, defaults));
      if (t) {
        setText("");
        onCreated?.(t);
        if (t.due) toast("success", `${t.title} · ${formatWhen(t.due)}`, { label: "Apri", run: () => openEditor({ collection: "tasks", id: t.id }) });
      }
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  return (
    <div className={clsx("hero-input rounded-2xl", className)}>
      <div className={clsx("flex items-center gap-3", big ? "px-4" : "px-3")}>
        <span className={clsx("grad flex shrink-0 items-center justify-center rounded-full text-white", big ? "h-7 w-7" : "h-5 w-5")}>
          <Plus size={big ? 16 : 13} strokeWidth={2.6} />
        </span>
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
            if (e.key === "Escape") (e.target as HTMLInputElement).value ? setText("") : (e.target as HTMLInputElement).blur();
          }}
          placeholder={placeholder}
          className={clsx("min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint", big ? "h-14 text-[16.5px]" : "h-10 text-[13.5px]")}
          aria-label="Nuova attività"
        />
        {text && (
          <button type="button" onClick={() => submit()} className="flex items-center gap-1 rounded-lg bg-panel-2 px-2 py-1 text-[11.5px] font-medium text-muted hover:text-text" title="Aggiungi (Invio)">
            <CornerDownLeft size={13} /> Invio
          </button>
        )}
      </div>
      {parsed && parsed.tokens.length > 0 && (
        <div className={clsx("border-t border-line py-2", big ? "px-4" : "px-3")}>
          <ParsedPreview parsed={parsed} mode="task" />
        </div>
      )}
    </div>
  );
}

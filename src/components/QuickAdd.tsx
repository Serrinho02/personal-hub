import clsx from "clsx";
import { CornerDownLeft, Inbox, Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { formatWhen } from "../core/dates";
import { parseCapture, parsedDue, type ParsedCapture } from "../core/parser";
import { describeRecurrence } from "../core/recurrence";
import type { Task } from "../core/types";
import { useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { useParseContext } from "./hooks";
import { Kbd } from "./ui";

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
      <span className={clsx("mr-1 inline-flex items-center gap-1 font-medium", mode === "task" ? "text-accent" : "text-muted")}>
        {mode === "task" ? <Plus size={12} /> : <Inbox size={12} />}
        {mode === "task" ? "Attività" : "Inbox"}
      </span>
      {parsed.title && <span className="mr-1 max-w-[260px] truncate text-text">«{parsed.title}»</span>}
      {chips.map((c, i) => (
        <span key={i} className="rounded px-1.5 py-px font-medium" style={{ color: c.color, background: `color-mix(in srgb, ${c.color} 13%, transparent)` }}>
          {c.label}
        </span>
      ))}
    </div>
  );
}

/**
 * Campo di cattura rapida. In modalità "auto": se il testo contiene una data o un orario
 * crea un'attività, altrimenti lo mette nell'Inbox. Ctrl+Invio forza attività, Maiusc+Invio forza Inbox.
 */
export function QuickAdd({
  mode = "auto",
  defaults,
  source = "manual",
  placeholder = "Aggiungi… es. «Inviare report a Pietro venerdì alle 10 #OOBM !alta»",
  autoFocus,
  onCreated,
  className,
  big,
}: {
  mode?: "auto" | "task" | "inbox";
  defaults?: Partial<Task>;
  source?: "manual" | "capture" | "widget";
  placeholder?: string;
  autoFocus?: boolean;
  onCreated?: (kind: "task" | "inbox") => void;
  className?: string;
  big?: boolean;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const ctx = useParseContext();
  const addTask = useHub((s) => s.addTask);
  const addInbox = useHub((s) => s.addInbox);
  const openEditor = useUi((s) => s.openEditor);
  const inputRef = useRef<HTMLInputElement>(null);
  const parsed = useMemo(() => (text.trim() ? parseCapture(text, { ...ctx, today: new Date() }) : null), [text, ctx]);
  const autoKind = (p: ParsedCapture | null): "task" | "inbox" => (mode === "task" ? "task" : mode === "inbox" ? "inbox" : p && (p.date || p.projectId || p.priority) ? "task" : "inbox");

  const submit = async (force?: "task" | "inbox") => {
    if (!parsed || busy) return;
    const kind = force ?? autoKind(parsed);
    setBusy(true);
    try {
      if (kind === "task") {
        if (!parsed.title) {
          toast("warning", "Scrivi anche cosa devi fare");
          return;
        }
        const t = await addTask(taskFromParsed(parsed, defaults));
        if (t) {
          toast("success", `Aggiunta: ${t.title}${t.due ? " · " + formatWhen(t.due) : ""}`, source === "manual" ? { label: "Apri", run: () => openEditor({ collection: "tasks", id: t.id }) } : undefined);
          setText("");
          onCreated?.("task");
        }
      } else {
        const item = await addInbox(text.trim(), source);
        if (item) {
          toast("success", "Salvato nell'Inbox");
          setText("");
          onCreated?.("inbox");
        }
      }
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  return (
    <div className={clsx("rounded-xl border border-line bg-panel transition-shadow focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15", className)}>
      <div className="flex items-center gap-2 px-3">
        <Plus size={big ? 18 : 16} className="shrink-0 text-accent" />
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit(e.ctrlKey ? "task" : e.shiftKey ? "inbox" : undefined);
            }
            if (e.key === "Escape") setText("");
          }}
          placeholder={placeholder}
          className={clsx("min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint", big ? "h-12 text-[16px]" : "h-10 text-[13.5px]")}
          aria-label="Cattura rapida"
        />
        {text && (
          <button type="button" onClick={() => submit()} className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-muted hover:bg-hover" title="Salva (Invio)">
            <CornerDownLeft size={13} />
          </button>
        )}
      </div>
      {parsed && (
        <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-1.5">
          <ParsedPreview parsed={parsed} mode={autoKind(parsed)} />
          <div className="hidden shrink-0 items-center gap-1 text-[10.5px] text-faint sm:flex">
            <Kbd>Ctrl</Kbd>+<Kbd>Invio</Kbd> attività · <Kbd>Maiusc</Kbd>+<Kbd>Invio</Kbd> Inbox
          </div>
        </div>
      )}
    </div>
  );
}

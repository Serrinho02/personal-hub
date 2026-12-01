import clsx from "clsx";
import { projectPath, projectTree } from "../core/projectTree";
import { Bell, BellOff, CalendarClock, CornerDownLeft, File as FileIcon, Flag, FolderPlus, Hash, Paperclip, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CATEGORY_COLORS } from "../core/model";
import { detectTrigger, matches, PRIORITY_OPTIONS, removeTrigger, timingOptions, type Trigger } from "../core/suggest";
import { formatWhen } from "../core/dates";
import { parseCapture, parsedDue, type ParsedCapture } from "../core/parser";
import { describeRecurrence } from "../core/recurrence";
import type { Priority, Task } from "../core/types";
import { filesFrom, isImageMime, saveFiles } from "../lib/files";
import { useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { useParseContext } from "./hooks";
import { Menu, PRIORITY_COLORS } from "./ui";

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

interface Suggestion {
  key: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  run: () => void;
  /** scelta equivalente, per creare subito l'attività con Invio quando la parola è scritta per intero */
  over?: Over;
  /** parole che, scritte per intero, valgono come conferma */
  words?: string;
}
const startsWith = (name: string, q: string) => normWordLoose(name).startsWith(normWordLoose(q));
const normWordLoose = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-_]/g, " ").trim();
type Over = { projectId?: string; due?: string; priority?: Priority };
const normWord = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Contenuto del menu "Progetto": ricerca, elenco e creazione di un nuovo progetto. */
export function ProjectMenu({ value, onPick, close }: { value?: string; onPick: (id: string | null) => void; close: () => void }) {
  const projects = useHub((s) => s.projects);
  const [q, setQ] = useState("");
  const tree = projectTree(projects, (p) => p.status !== "archived" && p.status !== "done").filter((t) => matches(q, t.project.name));
  const list = tree.map((t) => t.project).sort((a, b) => (q ? Number(startsWith(b.name, q)) - Number(startsWith(a.name, q)) : 0));
  const depthOf = Object.fromEntries(tree.map((t) => [t.project.id, q ? 0 : t.depth]));
  const exact = Object.values(projects).some((p) => p.name.toLowerCase() === q.trim().toLowerCase());
  const create = async () => {
    const p = await createProject(q.trim());
    if (p) (onPick(p.id), close());
  };
  return (
    <div className="flex flex-col">
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (list[0] && !(q.trim() && !exact && list.length === 0)) (onPick(list[0].id), close());
            else if (q.trim()) create();
          }
        }}
        placeholder="Cerca o crea un progetto…"
        className="m-1 h-8 rounded-md border border-line bg-panel-2 px-2 text-[12.5px] outline-none focus:border-accent"
      />
      {list.map((p) => (
        <button key={p.id} type="button" onClick={() => (onPick(p.id), close())} title={projectPath(p, projects)} className={clsx("flex h-8 items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-hover", value === p.id && "font-semibold text-accent")} style={{ paddingLeft: 8 + depthOf[p.id] * 14 }}>
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
          <span className="flex-1 truncate">{p.name}</span>
          {q && p.parentId && projects[p.parentId] && <span className="max-w-[45%] truncate text-[11px] text-faint">{projectPath(projects[p.parentId], projects)}</span>}
        </button>
      ))}
      {q.trim() && !exact && (
        <button type="button" onClick={create} className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-[13px] font-medium text-accent hover:bg-hover">
          <FolderPlus size={14} /> Crea progetto «{q.trim()}»
        </button>
      )}
      {!q && list.length === 0 && <div className="px-2 py-2 text-[12px] text-faint">Nessun progetto: scrivi un nome per crearlo.</div>}
      {value && (
        <button type="button" onClick={() => (onPick(null), close())} className="mt-1 flex h-8 items-center gap-2 rounded-md border-t border-line px-2 text-left text-[12.5px] text-muted hover:bg-hover">
          <X size={13} /> Nessun progetto
        </button>
      )}
    </div>
  );
}

export async function createProject(name: string) {
  if (!name) return null;
  const n = Object.keys(useHub.getState().projects).length;
  const p = await useHub.getState().addProject({ name, color: CATEGORY_COLORS[n % CATEGORY_COLORS.length] });
  if (p) toast("success", `Progetto «${name}» creato`);
  return p;
}

/** Contenuto del menu "Quando": scelte rapide, data e ora a mano. */
export function WhenMenu({ value, onPick, close }: { value?: string; onPick: (due: string | null) => void; close: () => void }) {
  const opts = useMemo(() => timingOptions(new Date()), []);
  const [date, setDate] = useState(value?.slice(0, 10) ?? "");
  const [time, setTime] = useState(value && value.length > 10 ? value.slice(11, 16) : "");
  return (
    <div className="flex flex-col">
      {opts.map((o) => (
        <button key={o.id} type="button" onClick={() => (onPick(o.due), close())} className="flex h-8 items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-hover">
          <span className="flex-1">{o.label}</span>
          <span className="text-[11.5px] text-faint">{formatWhen(o.due)}</span>
        </button>
      ))}
      <div className="mt-1 flex items-center gap-1.5 border-t border-line px-1 pt-2">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-8 min-w-0 flex-1 rounded-md border border-line bg-panel-2 px-1.5 text-[12.5px]" aria-label="Data" />
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-8 w-[88px] rounded-md border border-line bg-panel-2 px-1.5 text-[12.5px]" aria-label="Ora" />
        <button type="button" disabled={!date} onClick={() => (onPick(time ? `${date}T${time}` : date), close())} className="h-8 rounded-md bg-accent px-2.5 text-[12px] font-medium text-white disabled:opacity-40">
          OK
        </button>
      </div>
      {value && (
        <button type="button" onClick={() => (onPick(null), close())} className="mt-1 flex h-8 items-center gap-2 rounded-md px-2 text-left text-[12.5px] text-muted hover:bg-hover">
          <X size={13} /> Nessuna scadenza
        </button>
      )}
    </div>
  );
}

export function PriorityMenu({ value, onPick, close }: { value?: Priority; onPick: (p: Priority) => void; close: () => void }) {
  return (
    <div className="flex flex-col">
      {[...PRIORITY_OPTIONS, { value: 0 as Priority, label: "Nessuna", keys: "" }].map((o) => (
        <button key={o.value} type="button" onClick={() => (onPick(o.value), close())} className={clsx("flex h-8 items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-hover", value === o.value && "font-semibold")}>
          <Flag size={14} style={{ color: o.value ? PRIORITY_COLORS[o.value] : "var(--faint)" }} fill={o.value ? PRIORITY_COLORS[o.value] : "none"} />
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ChipButton({ active, color, icon, children, onClick, onClear, title }: { active?: boolean; color?: string; icon: ReactNode; children: ReactNode; onClick: () => void; onClear?: () => void; title?: string }) {
  return (
    <span className={clsx("inline-flex h-7 items-center rounded-full border text-[12px] font-medium transition-colors", active ? "border-transparent" : "border-line text-muted hover:text-text")} style={active ? { color: color ?? "var(--accent)", background: `color-mix(in srgb, ${color ?? "var(--accent)"} 13%, transparent)` } : undefined}>
      <button type="button" title={title} onClick={onClick} className="flex h-full items-center gap-1.5 pl-2.5 pr-2.5">
        {icon}
        {children}
      </button>
      {active && onClear && (
        <button type="button" aria-label="Togli" onClick={onClear} className="-ml-1.5 mr-1 rounded-full p-0.5 opacity-70 hover:opacity-100">
          <X size={12} />
        </button>
      )}
    </span>
  );
}

/**
 * Campo unico per creare attività. Invio aggiunge.
 * - Il testo viene interpretato: «domani alle 10», «ogni lunedì», !alta, #progetto.
 * - Suggerimenti: # progetti (Tab completa, si può creare un progetto), ! o - quando ricevere il promemoria.
 * - Pulsanti per progetto, quando, priorità e allegati; immagini e file si incollano o si trascinano.
 */
export function QuickAdd({
  defaults,
  placeholder = "Cosa devi fare?  # progetto · ! quando · incolla o trascina file",
  autoFocus,
  onCreated,
  className,
  big,
  compact,
  inputRef: externalRef,
}: {
  defaults?: Partial<Task>;
  placeholder?: string;
  autoFocus?: boolean;
  onCreated?: (t: Task) => void;
  className?: string;
  big?: boolean;
  /** senza la riga dei pulsanti (widget) */
  compact?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  // scelte fatte con pulsanti o suggerimenti: hanno la precedenza sul testo interpretato
  const [pickedProject, setPickedProject] = useState<string | null | undefined>(undefined);
  const [pickedDue, setPickedDue] = useState<string | null | undefined>(undefined);
  const [pickedPriority, setPickedPriority] = useState<Priority | undefined>(undefined);
  const [remind, setRemind] = useState(true);
  const [files, setFiles] = useState<{ file: File; url?: string }[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const ctx = useParseContext();
  const projects = useHub((s) => s.projects);
  const addTask = useHub((s) => s.addTask);
  const openEditor = useUi((s) => s.openEditor);
  const ownRef = useRef<HTMLInputElement>(null);
  const inputRef = externalRef ?? ownRef;
  const fileInput = useRef<HTMLInputElement>(null);
  const parsedNow = useMemo(() => (text.trim() ? parseCapture(text, { ...ctx, today: new Date() }) : null), [text, ctx]);
  useEffect(() => () => files.forEach((f) => f.url && URL.revokeObjectURL(f.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const parsed = parsedNow;
  const projectId = pickedProject !== undefined ? pickedProject ?? undefined : parsed?.projectId ?? defaults?.projectId;
  const parsedDueValue = parsed ? parsedDue(parsed) : undefined;
  const due = pickedDue !== undefined ? pickedDue ?? undefined : parsedDueValue ?? defaults?.due;
  const priority = (pickedPriority ?? parsed?.priority ?? defaults?.priority ?? 0) as Priority;
  const project = projectId ? projects[projectId] : undefined;

  // ---------------------------------------------------------------- suggerimenti
  const trigger: Trigger | null = useMemo(() => {
    const t = detectTrigger(text, caret);
    return t && t.start !== dismissed ? t : null;
  }, [text, caret, dismissed]);
  const complete = (t: Trigger) => {
    const next = removeTrigger(text, t);
    setText(next);
    const pos = Math.min(t.start, next.length);
    setCaret(pos);
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(pos, pos));
  };
  const suggestions: Suggestion[] = useMemo(() => {
    if (!trigger) return [];
    const q = trigger.query;
    if (trigger.char === "#") {
      const list = projectTree(projects, (p) => p.status !== "archived" && p.status !== "done")
        .map((t) => t.project)
        .filter((p) => matches(q, p.name))
        .sort((a, b) => Number(startsWith(b.name, q)) - Number(startsWith(a.name, q)))
        .slice(0, 8)
        .map<Suggestion>((p) => ({ key: p.id, label: p.name, hint: p.parentId && projects[p.parentId] ? projectPath(projects[p.parentId], projects) : undefined, icon: <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />, run: () => (setPickedProject(p.id), complete(trigger)), over: { projectId: p.id }, words: p.name }));
      const exact = Object.values(projects).some((p) => p.name.toLowerCase() === q.toLowerCase());
      if (q && !exact)
        list.push({
          key: "new",
          label: `Crea progetto «${q.replace(/[-_]/g, " ")}»`,
          icon: <FolderPlus size={14} className="text-accent" />,
          run: async () => {
            const p = await createProject(q.replace(/[-_]/g, " "));
            if (p) setPickedProject(p.id);
            complete(trigger);
          },
        });
      return list;
    }
    const timing = timingOptions(new Date())
      .filter((o) => matches(q, `${o.label} ${o.keys}`))
      .map<Suggestion>((o) => ({ key: o.id, label: o.label, hint: formatWhen(o.due), icon: <CalendarClock size={14} className="text-warn" />, run: () => (setPickedDue(o.due), setRemind(true), complete(trigger)), over: { due: o.due }, words: `${o.label.replace(/\(.*\)/, "")} ${o.keys.split(" ")[0]}` }));
    const prio =
      trigger.char === "!"
        ? PRIORITY_OPTIONS.filter((o) => matches(q, `${o.label} ${o.keys} priorita`)).map<Suggestion>((o) => ({
            key: `p${o.value}`,
            label: `Priorità ${o.label.toLowerCase()}`,
            icon: <Flag size={14} style={{ color: PRIORITY_COLORS[o.value] }} fill={PRIORITY_COLORS[o.value]} />,
            run: () => (setPickedPriority(o.value), complete(trigger)),
            over: { priority: o.value },
            words: o.label,
          }))
        : [];
    // scrivendo "!al…" la priorità è più probabile del tempo
    return q && prio.length && !timing.length ? prio : [...timing, ...prio];
  }, [trigger, projects, text]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setSel(0), [trigger?.char, trigger?.query]);
  const open = suggestions.length > 0;

  // ---------------------------------------------------------------- allegati
  const addFiles = (list: File[]) => {
    if (!list.length) return;
    setFiles((f) => [...f, ...list.map((file) => ({ file, url: isImageMime(file.type) ? URL.createObjectURL(file) : undefined }))]);
  };

  const reset = () => {
    setText("");
    setCaret(0);
    setPickedProject(undefined);
    setPickedDue(undefined);
    setPickedPriority(undefined);
    setRemind(true);
    files.forEach((f) => f.url && URL.revokeObjectURL(f.url));
    setFiles([]);
    setDismissed(null);
  };

  const submit = async (over?: Over & { text?: string }) => {
    if (busy) return;
    const parsed = over?.text !== undefined ? (over.text.trim() ? parseCapture(over.text, { ...ctx, today: new Date() }) : null) : parsedNow;
    const projectId = over?.projectId ?? (pickedProject !== undefined ? pickedProject ?? undefined : parsed?.projectId ?? defaults?.projectId);
    const due = over?.due ?? (pickedDue !== undefined ? pickedDue ?? undefined : (parsed ? parsedDue(parsed) : undefined) ?? defaults?.due);
    const priority = (over?.priority ?? pickedPriority ?? parsed?.priority ?? defaults?.priority ?? 0) as Priority;
    const title = parsed?.title ?? "";
    if (!title) {
      toast("warning", files.length ? "Scrivi anche cosa devi fare con questi file" : "Scrivi cosa devi fare");
      return;
    }
    setBusy(true);
    try {
      const base = taskFromParsed(parsed!, defaults);
      const hasTime = !!due && due.length > 10;
      const partial: Partial<Task> = {
        ...base,
        projectId,
        due,
        priority,
        // un orario scelto vale come promemoria (si può spegnere con la campanella)
        reminders: due && hasTime && (remind || parsed!.remind) ? [{ id: crypto.randomUUID().slice(0, 8), offsetMin: 0 }] : [],
      };
      const t = await addTask(partial);
      if (t) {
        if (files.length) {
          try {
            const atts = await saveFiles(t.id, files.map((f) => f.file));
            await useHub.getState().updateTask(t.id, { attachments: [...t.attachments, ...atts] });
          } catch (e) {
            toast("error", e instanceof Error ? e.message : String(e));
          }
        }
        reset();
        onCreated?.(t);
        toast("success", `${t.title}${t.due ? ` · ${formatWhen(t.due)}` : ""}`, { label: "Modifica", run: () => openEditor({ collection: "tasks", id: t.id }) });
      }
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const syncCaret = (el: HTMLInputElement) => setCaret(el.selectionStart ?? el.value.length);

  return (
    <div
      className={clsx("hero-input relative rounded-2xl", dragOver && "ring-2 ring-accent", className)}
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes("Files")) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        const list = filesFrom(e.dataTransfer);
        setDragOver(false);
        if (list.length) {
          e.preventDefault();
          addFiles(list);
        }
      }}
    >
      <div className={clsx("flex items-center gap-3", big ? "px-4" : "px-3")}>
        <span className={clsx("grad flex shrink-0 items-center justify-center rounded-full text-white", big ? "h-7 w-7" : "h-5 w-5")}>
          <Plus size={big ? 16 : 13} strokeWidth={2.6} />
        </span>
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          value={text}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          onChange={(e) => {
            setText(e.target.value);
            syncCaret(e.target);
          }}
          onSelect={(e) => syncCaret(e.currentTarget)}
          onPaste={(e) => {
            const list = filesFrom(e.clipboardData);
            if (list.length) {
              e.preventDefault();
              addFiles(list);
            }
          }}
          onKeyDown={(e) => {
            if (open) {
              if (e.key === "ArrowDown") return (e.preventDefault(), setSel((i) => (i + 1) % suggestions.length));
              if (e.key === "ArrowUp") return (e.preventDefault(), setSel((i) => (i - 1 + suggestions.length) % suggestions.length));
              const s = suggestions[sel];
              // «!alta», «#Tesi», «!domani» scritti per intero: Invio crea subito l'attività
              if (e.key === "Enter" && s?.over && trigger && trigger.query.length >= 2) {
                const q = normWord(trigger.query);
                const full = [normWord(s.words ?? ""), ...(s.words ?? "").split(/\s+/).map(normWord)].includes(q);
                if (full) return (e.preventDefault(), e.stopPropagation(), submit({ ...s.over, text: removeTrigger(text, trigger) }));
              }
              if (e.key === "Tab" || e.key === "Enter") return (e.preventDefault(), e.stopPropagation(), s?.run());
              if (e.key === "Escape") return (e.preventDefault(), e.stopPropagation(), setDismissed(trigger!.start));
            }
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
            if (e.key === "Escape") (e.target as HTMLInputElement).value ? reset() : (e.target as HTMLInputElement).blur();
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

      {open && (
        <div role="listbox" className="anim-fade absolute left-3 right-3 top-[calc(100%-6px)] z-40 max-h-[300px] overflow-y-auto rounded-xl border border-line bg-panel p-1 shadow-2xl">
          <div className="px-2 pb-1 pt-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">
            {trigger!.char === "#" ? "Progetto" : trigger!.char === "!" ? "Quando · priorità" : "Quando"} · Tab o Invio per scegliere
          </div>
          {suggestions.map((s, i) => (
            <button
              key={s.key}
              type="button"
              role="option"
              aria-selected={i === sel}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setSel(i)}
              onClick={() => s.run()}
              className={clsx("flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px]", i === sel && "bg-accent-soft")}
            >
              <span className="flex w-4 justify-center">{s.icon}</span>
              <span className="flex-1 truncate">{s.label}</span>
              {s.hint && <span className="text-[11.5px] text-faint">{s.hint}</span>}
            </button>
          ))}
        </div>
      )}

      {(!compact || text || files.length > 0) && (
        <div className={clsx("flex flex-wrap items-center gap-1.5 border-t border-line py-2", big ? "px-4" : "px-3")}>
          <Menu
            width={260}
            trigger={(o) => (
              <ChipButton active={!!project} color={project?.color} icon={project ? <span className="h-2 w-2 rounded-full" style={{ background: project.color }} /> : <Hash size={13} />} onClick={o} onClear={() => setPickedProject(null)} title="Progetto (oppure scrivi #)">
                {project ? project.name : "Progetto"}
              </ChipButton>
            )}
          >
            {(close) => <ProjectMenu value={projectId} onPick={(id) => setPickedProject(id)} close={close} />}
          </Menu>
          <Menu
            width={280}
            trigger={(o) => (
              <ChipButton active={!!due} color="var(--warn)" icon={<CalendarClock size={13} />} onClick={o} onClear={() => setPickedDue(null)} title="Quando (oppure scrivi ! o -)">
                {due ? (parsed?.deadline && pickedDue === undefined ? "Entro " : "") + formatWhen(due) : "Quando"}
              </ChipButton>
            )}
          >
            {(close) => <WhenMenu value={due} onPick={(d) => setPickedDue(d)} close={close} />}
          </Menu>
          {due && due.length > 10 && (
            <button type="button" onClick={() => setRemind(!remind)} title={remind ? "Promemoria attivo: clic per toglierlo" : "Nessun promemoria: clic per riceverlo"} className={clsx("flex h-7 w-7 items-center justify-center rounded-full", remind ? "bg-accent-soft text-accent" : "text-faint hover:text-text")}>
              {remind ? <Bell size={13} /> : <BellOff size={13} />}
            </button>
          )}
          <Menu
            width={180}
            trigger={(o) => (
              <ChipButton active={priority > 0} color={PRIORITY_COLORS[priority]} icon={<Flag size={13} fill={priority > 0 ? PRIORITY_COLORS[priority] : "none"} />} onClick={o} onClear={() => setPickedPriority(0)} title="Priorità">
                {priority > 0 ? ["", "Bassa", "Media", "Alta", "Urgente"][priority] : "Priorità"}
              </ChipButton>
            )}
          >
            {(close) => <PriorityMenu value={priority} onPick={(p) => setPickedPriority(p)} close={close} />}
          </Menu>
          <ChipButton icon={<Paperclip size={13} />} onClick={() => fileInput.current?.click()} title="Allega file (o incollali / trascinali qui)">
            Allega
          </ChipButton>
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              addFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          {parsed?.recurrence && <span className="text-[11.5px] font-medium text-[#8b5cf6]">{describeRecurrence(parsed.recurrence)}</span>}
          {parsed?.title && (text.length > 0) && <span className="ml-auto max-w-[260px] truncate text-[11.5px] text-faint">«{parsed.title}»</span>}
        </div>
      )}

      {files.length > 0 && (
        <div className={clsx("flex flex-wrap gap-2 pb-3", big ? "px-4" : "px-3")}>
          {files.map((f, i) => (
            <div key={i} className="group relative flex h-14 items-center gap-2 overflow-hidden rounded-lg border border-line bg-panel-2 pr-2">
              {f.url ? <img src={f.url} alt="" className="h-14 w-14 object-cover" /> : <FileIcon size={18} className="ml-3 text-muted" />}
              <span className="max-w-[160px] truncate text-[12px]">{f.file.name || "immagine incollata"}</span>
              <button type="button" aria-label="Togli allegato" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} className="rounded-full bg-panel p-0.5 text-muted shadow-sm hover:text-danger">
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      {dragOver && <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl bg-accent-soft/80 text-[13px] font-medium text-accent">Rilascia per allegare</div>}
    </div>
  );
}

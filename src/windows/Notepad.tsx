import clsx from "clsx";
import { Archive, ExternalLink, ListChecks, NotebookPen, Pin, PinOff, Plus, StickyNote, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { RichEditor } from "../components/editor/RichEditor";
import { useNow, useParseContext } from "../components/hooks";
import { ParsedPreview, taskFromParsed } from "../components/QuickAdd";
import { Toasts } from "../components/Shell";
import { DueBadge } from "../components/TaskRow";
import { IconButton, TaskCheck } from "../components/ui";
import { datePart, formatWhen, todayISO } from "../core/dates";
import { parseCapture } from "../core/parser";
import type { Note, Task } from "../core/types";
import { useBackendEvents, useTheme } from "../effects";
import { backend } from "../lib/backend";
import { useHub } from "../store/hub";
import { toast } from "../store/ui";

type Tab = "notes" | "todo";
const TAB_KEY = "personal-hub-notepad-tab";

const isEmptyDoc = (doc: unknown) => {
  const d = doc as { content?: { content?: unknown[] }[] } | undefined;
  return !d?.content?.length || (d.content.length === 1 && !d.content[0].content?.length);
};

/** Pagina delle note usata dal blocco: la crea al primo uso (o se è stata eliminata). */
function useNotepadNote(): Note | undefined {
  const ready = useHub((s) => s.status === "ready");
  const id = useHub((s) => s.settings.notepadNoteId);
  const note = useHub((s) => (id ? s.notes[id] : undefined));
  const creating = useRef(false);
  useEffect(() => {
    if (!ready || note || creating.current) return;
    creating.current = true;
    (async () => {
      const n = await useHub.getState().addNote({ title: "Blocco appunti", icon: "📝", pinned: true });
      if (n) await useHub.getState().updateSettings({ notepadNoteId: n.id });
      creating.current = false;
    })();
  }, [ready, note]);
  return note;
}

function NotesTab() {
  const note = useNotepadNote();
  const update = useHub((s) => s.updateNote);
  if (!note) return <div className="p-4 text-center text-[12px] text-faint">Preparo il blocco…</div>;

  /** Sposta gli appunti in una pagina datata e svuota il blocco. */
  const archive = async () => {
    if (isEmptyDoc(note.doc) && !note.body.trim()) return toast("info", "Il blocco è già vuoto");
    const today = new Date();
    const title = `Appunti del ${today.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" })}`;
    const page = await useHub.getState().addNote({ title, icon: "🗒️", doc: note.doc, body: note.body });
    if (!page) return;
    await update(note.id, { doc: { type: "doc", content: [{ type: "paragraph" }] }, body: "" });
    toast("success", `Archiviati in «${title}»`, { label: "Apri", run: () => backend().windowShow("main", `notes:${page.id}`) });
  };

  return (
    <>
      <div className="notepad-editor selectable min-h-0 flex-1 overflow-y-auto px-3 pt-2">
        <RichEditor
          ownerId={note.id}
          doc={note.doc}
          placeholder="Scrivi qui… «/» per checklist, titoli, tabelle. Le immagini si incollano."
          onChange={(json, text) => update(note.id, { doc: json, body: text.trim() })}
        />
      </div>
      <footer className="flex h-8 shrink-0 items-center gap-1 border-t border-line px-2 text-[11px] text-faint">
        <span className="flex-1 truncate">Salvato automaticamente · anche in Note</span>
        <IconButton title="Archivia: sposta gli appunti in una pagina con la data di oggi e svuota il blocco" onClick={archive}>
          <Archive size={13} />
        </IconButton>
        <IconButton title="Apri nelle note" onClick={() => backend().windowShow("main", `notes:${note.id}`)}>
          <NotebookPen size={13} />
        </IconButton>
      </footer>
    </>
  );
}

function TodoRow({ task, now }: { task: Task; now: Date }) {
  const complete = useHub((s) => s.completeTask);
  const done = task.status === "done";
  return (
    <div className="group flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-hover">
      <div className="pt-px">
        <TaskCheck size={16} done={done} priority={task.priority} onToggle={() => complete(task.id)} />
      </div>
      <div className="min-w-0 flex-1">
        <div className={clsx("text-[12.5px] leading-snug", done && "text-faint line-through")}>{task.title}</div>
        {!done && task.due && (
          <div className="mt-0.5">
            <DueBadge task={task} now={now} />
          </div>
        )}
      </div>
      <div className="flex opacity-0 transition-opacity group-hover:opacity-100">
        <IconButton title="Apri nell'app" onClick={() => backend().windowShow("main", `task:${task.id}`)}>
          <ExternalLink size={13} />
        </IconButton>
        <IconButton title="Elimina" onClick={() => useHub.getState().deleteTask(task.id)}>
          <Trash2 size={13} />
        </IconButton>
      </div>
    </div>
  );
}

function TodoTab({ tasks }: { tasks: Task[] }) {
  const [text, setText] = useState("");
  const ctx = useParseContext();
  const now = useNow(30_000);
  const parsed = useMemo(() => (text.trim() ? parseCapture(text, { ...ctx, today: new Date() }) : null), [text, ctx]);
  const inputRef = useRef<HTMLInputElement>(null);
  const add = async () => {
    if (!parsed?.title) return;
    const t = await useHub.getState().addTask({ ...taskFromParsed(parsed), origin: "notepad" });
    if (t) {
      setText("");
      if (t.due) toast("success", `${t.title} · ${formatWhen(t.due)}`);
    }
    inputRef.current?.focus();
  };
  const open = tasks.filter((t) => t.status !== "done");
  const done = tasks.filter((t) => t.status === "done");
  return (
    <>
      <div className="shrink-0 p-2">
        <div className="rounded-lg border border-line bg-panel focus-within:border-accent">
          <div className="flex items-center gap-1.5 px-2">
            <Plus size={14} className="shrink-0 text-accent" />
            <input
              ref={inputRef}
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.preventDefault(), add());
                if (e.key === "Escape") setText("");
              }}
              placeholder="Da fare… es. «chiamare Marco domani alle 10»"
              className="h-8 min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-faint"
            />
          </div>
          {parsed && parsed.tokens.length > 0 && (
            <div className="border-t border-line px-2 py-1">
              <ParsedPreview parsed={parsed} mode="task" />
            </div>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-2">
        {open.map((t) => (
          <TodoRow key={t.id} task={t} now={now} />
        ))}
        {open.length === 0 && <div className="px-3 py-5 text-center text-[12px] text-faint">Niente in sospeso. Scrivi sopra e premi Invio.</div>}
        {done.length > 0 && (
          <>
            <div className="px-2 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Fatte oggi</div>
            {done.map((t) => (
              <TodoRow key={t.id} task={t} now={now} />
            ))}
          </>
        )}
      </div>
      <footer className="flex h-8 shrink-0 items-center border-t border-line px-3 text-[11px] text-faint">Diventano attività vere: le trovi anche in Oggi e nelle liste.</footer>
    </>
  );
}

export function NotepadApp() {
  useTheme();
  useBackendEvents();
  const status = useHub((s) => s.status);
  const tasksMap = useHub((s) => s.tasks);
  const [pinned, setPinned] = useState(true);
  const [tab, setTabState] = useState<Tab>(() => {
    try {
      return localStorage.getItem(TAB_KEY) === "todo" ? "todo" : "notes";
    } catch {
      return "notes";
    }
  });
  const setTab = (t: Tab) => {
    setTabState(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* preferenza solo locale */
    }
  };
  useEffect(() => {
    useHub.getState().boot();
    const p = backend().on("hub://reloaded", () => useHub.getState().reload().catch(() => {}));
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === "1") (e.preventDefault(), setTab("notes"));
      if (e.ctrlKey && e.key === "2") (e.preventDefault(), setTab("todo"));
    };
    window.addEventListener("keydown", onKey);
    return () => {
      p.then((u) => u());
      window.removeEventListener("keydown", onKey);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const todos = useMemo(() => {
    const today = todayISO();
    return Object.values(tasksMap)
      .filter((t) => t.origin === "notepad" && !t.parentId && (t.status !== "done" ? t.status !== "cancelled" : !!t.completedAt && datePart(t.completedAt) === today))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [tasksMap]);
  const openCount = todos.filter((t) => t.status !== "done").length;

  const tabBtn = (t: Tab, label: string, icon: React.ReactNode, count?: number) => (
    <button
      type="button"
      onClick={() => setTab(t)}
      title={t === "notes" ? "Appunti (Ctrl+1)" : "Da fare (Ctrl+2)"}
      className={clsx("flex h-6 items-center gap-1 rounded-md px-2 text-[12px] font-medium", tab === t ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover")}
    >
      {icon} {label}
      {!!count && <span className="rounded-full bg-accent px-1.5 text-[10px] leading-4 text-white">{count}</span>}
    </button>
  );

  return (
    <div className="flex h-full flex-col overflow-hidden bg-bg">
      <header data-tauri-drag-region className="flex h-9 shrink-0 items-center gap-1 border-b border-line bg-panel pl-2 pr-1">
        <StickyNote size={14} className="pointer-events-none mx-0.5 text-accent" />
        {tabBtn("notes", "Appunti", null)}
        {tabBtn("todo", "Da fare", <ListChecks size={12} />, openCount)}
        <span data-tauri-drag-region className="h-full flex-1" />
        <IconButton
          title={pinned ? "Non tenere in primo piano" : "Tieni in primo piano"}
          onClick={() => {
            backend().setAlwaysOnTop(!pinned);
            setPinned(!pinned);
          }}
        >
          {pinned ? <Pin size={13} /> : <PinOff size={13} />}
        </IconButton>
        <IconButton title="Nascondi (si riapre dall'icona nella barra o dal widget)" onClick={() => backend().windowHide("notepad")}>
          <X size={14} />
        </IconButton>
      </header>
      {status !== "ready" ? (
        <div className="p-4 text-center text-[12px] text-muted">Apri Personal Hub per scegliere la cartella dei dati.</div>
      ) : tab === "notes" ? (
        <NotesTab />
      ) : (
        <TodoTab tasks={todos} />
      )}
      <Toasts />
    </div>
  );
}

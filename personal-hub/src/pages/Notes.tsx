import clsx from "clsx";
import type { Editor } from "@tiptap/core";
import { ChevronDown, ChevronRight, Download, FileDown, FileText, FileType2, Folder, FolderInput, FolderKanban, FolderOpen, FolderPlus, ListChecks, Loader2, Mail, MoreHorizontal, NotebookPen, Pin, Plus, Search, Trash2, Upload, Waypoints, ZoomIn, ZoomOut } from "lucide-react";
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EmojiPicker } from "../components/EmojiPicker";
import { FindBar } from "../components/editor/FindBar";
import { nextZoom } from "../components/editor/Toolbar";
import { RichEditor } from "../components/editor/RichEditor";
import { useParseContext } from "../components/hooks";
import { taskFromParsed } from "../components/QuickAdd";
import { TaskRow } from "../components/TaskRow";
import { Button, EmptyState, IconButton, Input, Menu, MenuItem, Select } from "../components/ui";
import { relativeDay, todayISO } from "../core/dates";
import { docToMarkdown, textToDoc, type PMNode } from "../core/markdown";
import { ancestors as projectAncestors, projectTree, withDescendants } from "../core/projectTree";
import { ancestors, canMoveInto, descendants, isEmailNote, isFileNote, isFolder, isPdfNote, movePatches, moveTargets, sortPages, type MoveDest } from "../core/notesTree";
import { parseCapture } from "../core/parser";
import { norm } from "../core/search";
import type { Note } from "../core/types";
import { asHubError, backend } from "../lib/backend";
import { isEmailFile } from "../lib/email";
import { fileToBase64, filesFrom, formatSize, isPdf, saveFiles } from "../lib/files";
import { list, useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { backlinksOf, linksOf } from "../core/links";
import { NoteGraph } from "../components/NoteGraph";
import { snippetAround } from "../lib/textExtract";
import { NoteLinkContext } from "../components/editor/noteLink";

const PdfView = lazy(() => import("../components/pdf/PdfView"));
const EmailView = lazy(() => import("../components/EmailView"));

const KIND_LABEL: Partial<Record<Note["kind"], string>> = { note: "Nota", meeting: "Riunione", reference: "Riferimento" };
const DRAG_TYPE = "application/x-ph-note";

// ------------------------------------------------------------------ azioni condivise dall'albero e dalle viste

interface NotesActions {
  all: Note[];
  create(parent?: Note, inProject?: string, kind?: Note["kind"]): Promise<void>;
  attachFiles(files: File[], parent?: Note, inProject?: string): Promise<void>;
  move(id: string, dest: MoveDest): Promise<void>;
  remove(note: Note): Promise<void>;
  select(id: string): void;
}
const NotesCtx = createContext<NotesActions | null>(null);
const useNotes = () => useContext(NotesCtx)!;

export function NoteIcon({ note, size = 13, open }: { note: Note; size?: number; open?: boolean }) {
  if (note.icon) return <>{note.icon}</>;
  if (isFolder(note)) return open ? <FolderOpen size={size} className="inline text-amber-500" /> : <Folder size={size} className="inline text-amber-500" />;
  if (isPdfNote(note)) return <span className="inline-flex items-center rounded bg-red-500 px-[3px] text-[8px] font-bold leading-[12px] text-white">PDF</span>;
  if (isEmailNote(note)) return <Mail size={size} className="inline text-sky-600" />;
  return <FileText size={size} className="inline text-muted" />;
}

/** Scelta di un PDF da disco (input nascosto). */
function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = accept;
    inp.multiple = multiple;
    inp.onchange = () => resolve(Array.from(inp.files ?? []));
    inp.click();
  });
}

// ------------------------------------------------------------------ stato di apertura dell'albero (solo interfaccia)

function useExpanded() {
  const [open, setOpen] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem("ph-tree-open") ?? "[]"));
    } catch {
      return new Set();
    }
  });
  const toggle = (id: string, force?: boolean) =>
    setOpen((s) => {
      if (force !== undefined && s.has(id) === force) return s;
      const n = new Set(s);
      if (force ?? !n.has(id)) n.add(id);
      else n.delete(id);
      try {
        localStorage.setItem("ph-tree-open", JSON.stringify([...n]));
      } catch {
        /* preferenza solo locale */
      }
      return n;
    });
  return { open, toggle };
}

/** Menu «+» di una cartella o pagina: nuova pagina, nuova cartella, PDF. */
function AddMenuItems({ parent, inProject, close }: { parent?: Note; inProject?: string; close: () => void }) {
  const { create, attachFiles } = useNotes();
  return (
    <>
      <MenuItem icon={<FileText size={14} />} onClick={() => (close(), create(parent, inProject))}>
        {parent ? "Nuova pagina qui dentro" : "Nuova pagina"}
      </MenuItem>
      <MenuItem icon={<FolderPlus size={14} />} onClick={() => (close(), create(parent, inProject, "folder"))}>
        Nuova cartella
      </MenuItem>
      <MenuItem
        icon={<Upload size={14} />}
        onClick={async () => {
          close();
          const f = await pickFiles("application/pdf,.pdf,.eml,.msg,message/rfc822", true);
          if (f.length) await attachFiles(f, parent, inProject);
        }}
      >
        Allega PDF o email…
      </MenuItem>
    </>
  );
}

/** Destinazione di trascinamento: elementi dell'albero e file PDF da Esplora risorse. */
function useDropTarget(onNote: (id: string) => void, onFiles?: (files: File[]) => void, accepts?: (id: string | null) => boolean) {
  const [over, setOver] = useState(false);
  const isNote = (e: React.DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE);
  const isFile = (e: React.DragEvent) => !!onFiles && e.dataTransfer.types.includes("Files");
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent) => {
        if (!isNote(e) && !isFile(e)) return;
        if (isNote(e) && accepts && !accepts(dragging.id)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        if (!over) setOver(true);
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (e: React.DragEvent) => {
        setOver(false);
        if (isNote(e)) {
          e.preventDefault();
          e.stopPropagation();
          const id = e.dataTransfer.getData(DRAG_TYPE);
          if (id) onNote(id);
        } else if (isFile(e)) {
          e.preventDefault();
          e.stopPropagation();
          onFiles!(filesFrom(e.dataTransfer));
        }
      },
    },
  };
}
/** Elemento trascinato in questo momento (i dati del trascinamento non sono leggibili durante dragover). */
const dragging: { id: string | null } = { id: null };

function TreeNode({ note, depth, selected, expanded }: { note: Note; depth: number; selected?: string; expanded: ReturnType<typeof useExpanded> }) {
  const { all, select, move, attachFiles } = useNotes();
  const children = all.filter((n) => n.parentId === note.id).sort(sortPages);
  const isOpen = expanded.open.has(note.id);
  const container = !isFileNote(note);
  const drop = useDropTarget(
    (id) => {
      move(id, { parentId: note.id });
      expanded.toggle(note.id, true);
    },
    container ? (files) => (expanded.toggle(note.id, true), attachFiles(files, note)) : undefined,
    (id) => container && !!id && canMoveInto(id, note.id, all),
  );
  return (
    <>
      <div
        role="treeitem"
        aria-selected={selected === note.id}
        aria-expanded={children.length ? isOpen : undefined}
        tabIndex={0}
        draggable
        data-note={note.id}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, note.id);
          e.dataTransfer.effectAllowed = "move";
          dragging.id = note.id;
        }}
        onDragEnd={() => (dragging.id = null)}
        {...drop.props}
        onClick={() => {
          select(note.id);
          if (isFolder(note)) expanded.toggle(note.id, true);
        }}
        onKeyDown={(e) => e.key === "Enter" && select(note.id)}
        className={clsx(
          "group flex h-7 cursor-default items-center gap-1 rounded-md pr-1 text-[13px]",
          selected === note.id ? "bg-accent-soft font-medium text-accent" : "hover:bg-hover",
          drop.over && "bg-accent-soft ring-2 ring-accent/60",
        )}
        style={{ paddingLeft: 4 + depth * 14 }}
      >
        <button
          type="button"
          aria-label={isOpen ? "Comprimi" : "Espandi"}
          onClick={(e) => {
            e.stopPropagation();
            expanded.toggle(note.id);
          }}
          className={clsx("flex h-5 w-5 shrink-0 items-center justify-center rounded text-faint hover:bg-panel-2", !children.length && "invisible")}
        >
          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>
        <span className="w-5 shrink-0 text-center text-[13px]">
          <NoteIcon note={note} open={isOpen} />
        </span>
        <span className="flex-1 truncate">{note.title || (isFolder(note) ? "Nuova cartella" : "Senza titolo")}</span>
        {note.pinned && <Pin size={11} className="shrink-0 text-accent" />}
        {container && (
          <span onClick={(e) => e.stopPropagation()} className="opacity-0 group-hover:opacity-100">
            <Menu
              width={220}
              trigger={(open) => (
                <button type="button" title="Aggiungi dentro" aria-label="Aggiungi dentro" onClick={() => (expanded.toggle(note.id, true), open())} className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted hover:bg-panel-2">
                  <Plus size={13} />
                </button>
              )}
            >
              {(close) => <AddMenuItems parent={note} close={close} />}
            </Menu>
          </span>
        )}
      </div>
      {isOpen && children.map((c) => <TreeNode key={c.id} note={c} depth={depth + 1} selected={selected} expanded={expanded} />)}
    </>
  );
}

/** Intestazione di sezione dell'albero (Pagine / progetto): accetta elementi trascinati, che vanno al primo livello. */
function SectionHeader({ label, projectId, color, depth = 0 }: { label: string; projectId?: string; color?: string; depth?: number }) {
  const { move, attachFiles } = useNotes();
  const drop = useDropTarget(
    (id) => move(id, { projectId }),
    (files) => attachFiles(files, undefined, projectId),
  );
  return (
    <div {...drop.props} data-section={projectId ?? "none"} style={{ paddingLeft: 8 + depth * 12 }} className={clsx("group flex items-center gap-1.5 rounded-md px-2 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-wide text-faint", drop.over && "bg-accent-soft text-accent")}>
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}
      <span className="flex-1 truncate">{label}</span>
      <Menu
        width={220}
        align="right"
        trigger={(open) => (
          <button type="button" title={`Aggiungi in ${label}`} aria-label={`Aggiungi in ${label}`} onClick={open} className="opacity-0 group-hover:opacity-100">
            <Plus size={12} />
          </button>
        )}
      >
        {(close) => <AddMenuItems inProject={projectId} close={close} />}
      </Menu>
    </div>
  );
}

// ------------------------------------------------------------------ intestazione comune a pagina, cartella e PDF

function MoveMenuItems({ note, close }: { note: Note; close: () => void }) {
  const { all, move } = useNotes();
  const projects = useHub((s) => s.projects);
  const groups: { id?: string; name: string; color?: string; depth?: number }[] = [{ name: "Senza progetto" }, ...projectTree(projects, (p) => p.status !== "archived" || p.id === note.projectId).map((t) => ({ id: t.project.id, name: t.project.name, color: t.project.color, depth: t.depth }))];
  const go = (dest: MoveDest) => (close(), move(note.id, dest));
  return (
    <div className="max-h-80 overflow-y-auto">
      {groups.map((g) => (
        <div key={g.id ?? "none"}>
          <MenuItem onClick={() => go({ projectId: g.id })}>
            <span className="flex items-center gap-1.5 font-medium" style={{ paddingLeft: (g.depth ?? 0) * 12 }}>
              {g.color ? <span className="h-2 w-2 rounded-full" style={{ background: g.color }} /> : <NotebookPen size={12} />}
              {g.name}
              {!note.parentId && (note.projectId ?? "") === (g.id ?? "") && <span className="text-[11px] font-normal text-faint">(qui)</span>}
            </span>
          </MenuItem>
          {moveTargets(note.id, all, g.id)
            .filter((t) => !isFileNote(t.note))
            .map((t) => (
              <MenuItem key={t.note.id} onClick={() => go({ parentId: t.note.id })}>
                <span className="flex items-center gap-1.5 truncate" style={{ paddingLeft: 12 + t.depth * 12 }}>
                  <span className="w-4 text-center">
                    <NoteIcon note={t.note} size={12} />
                  </span>
                  <span className="truncate">{t.note.title || "Senza titolo"}</span>
                  {note.parentId === t.note.id && <span className="text-[11px] text-faint">(qui)</span>}
                </span>
              </MenuItem>
            ))}
        </div>
      ))}
    </div>
  );
}

function NoteHeader({ note, actions, extraMenu, onTitleEnter, children }: { note: Note; actions?: ReactNode; extraMenu?: (close: () => void) => ReactNode; onTitleEnter?: () => void; children?: ReactNode }) {
  const { remove, select } = useNotes();
  const notes = useHub((s) => s.notes);
  const projects = useHub((s) => s.projects);
  const update = useHub((s) => s.updateNote);
  const navigate = useUi((s) => s.navigate);
  const [title, setTitle] = useState(note.title);
  useEffect(() => setTitle(note.title), [note.id, note.title]);
  const crumbs = ancestors(note, notes);
  const project = note.projectId ? projects[note.projectId] : undefined;
  const what = isFolder(note) ? "cartella" : isPdfNote(note) ? "PDF" : isEmailNote(note) ? "email" : "pagina";
  return (
    <>
      <div className="mb-6 flex items-center gap-1 text-[12px] text-muted">
        {project && (
          <button type="button" className="flex items-center gap-1 rounded px-1 hover:bg-hover" onClick={() => navigate({ page: "project", id: project.id })}>
            <FolderKanban size={12} /> {project.name}
          </button>
        )}
        {crumbs.map((c) => (
          <span key={c.id} className="flex items-center gap-1">
            {(project || crumbs[0] !== c) && <span className="text-faint">/</span>}
            <button type="button" className="flex items-center gap-1 rounded px-1 hover:bg-hover" onClick={() => select(c.id)}>
              <NoteIcon note={c} size={12} /> {c.title || "Senza titolo"}
            </button>
          </span>
        ))}
        <div className="flex-1" />
        {actions}
        <IconButton title={note.pinned ? "Togli da in evidenza" : "Metti in evidenza"} onClick={() => update(note.id, { pinned: !note.pinned })} className={note.pinned ? "text-accent" : ""}>
          <Pin size={14} />
        </IconButton>
        <Menu
          align="right"
          width={290}
          trigger={(open) => (
            <IconButton title="Sposta in…" onClick={open}>
              <FolderInput size={15} />
            </IconButton>
          )}
        >
          {(close) => (
            <>
              <div className="px-2 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Sposta in…</div>
              <MoveMenuItems note={note} close={close} />
            </>
          )}
        </Menu>
        <Menu
          align="right"
          width={250}
          trigger={(open) => (
            <IconButton title="Altre azioni" onClick={open}>
              <MoreHorizontal size={15} />
            </IconButton>
          )}
        >
          {(close) => (
            <>
              {extraMenu?.(close)}
              <MenuItem danger icon={<Trash2 size={14} />} onClick={() => (close(), remove(note))}>
                Elimina {what}
              </MenuItem>
            </>
          )}
        </Menu>
      </div>

      <EmojiPicker
        value={note.icon}
        onChange={(icon) => update(note.id, { icon })}
        trigger={(open) => (
          <button type="button" onClick={open} title="Cambia icona" aria-label="Cambia icona" className="mb-2 flex h-14 w-14 items-center justify-center rounded-lg text-[40px] leading-none hover:bg-hover">
            {note.icon ?? (isFolder(note) ? <Folder size={36} className="text-amber-500/70" /> : isPdfNote(note) ? <span className="rounded-md bg-red-500 px-1.5 py-0.5 text-[15px] font-bold text-white">PDF</span> : isEmailNote(note) ? <Mail size={36} className="text-sky-600" /> : <FileText size={36} className="text-faint" />)}
          </button>
        )}
      />
      <input
        // pagina appena creata: si scrive subito il titolo
        autoFocus={!note.title && !isFolder(note) && Date.now() - Date.parse(note.createdAt) < 5000}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title !== note.title && update(note.id, { title })}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
            onTitleEnter?.();
          }
        }}
        placeholder={isFolder(note) ? "Nome della cartella" : "Senza titolo"}
        className="w-full bg-transparent text-[34px] font-bold leading-tight tracking-tight outline-none placeholder:text-faint/70"
        aria-label={`Titolo ${isFolder(note) ? "della cartella" : isPdfNote(note) ? "del PDF" : isEmailNote(note) ? "dell'email" : "della pagina"}`}
      />
      {children}
    </>
  );
}

// ------------------------------------------------------------------ pagina

/** Voci di checklist collegate ad attività: tiene allineati spunta e stato. */
function syncLinkedItems(editor: Editor, tasks: ReturnType<typeof useHub.getState>["tasks"], fromEditor: boolean) {
  const updates: { pos: number; checked: boolean }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== "taskItem" || !node.attrs.taskId) return;
    const t = tasks[node.attrs.taskId as string];
    if (!t) return;
    const done = t.status === "done";
    if (fromEditor) {
      if (node.attrs.checked && t.status !== "done" && t.status !== "cancelled") useHub.getState().completeTask(t.id);
      else if (!node.attrs.checked && done) useHub.getState().reopenTask(t.id);
    } else if (done !== !!node.attrs.checked) updates.push({ pos, checked: done });
  });
  if (updates.length) {
    const tr = editor.state.tr;
    for (const u of updates) tr.setNodeMarkup(u.pos, undefined, { ...editor.state.doc.nodeAt(u.pos)!.attrs, checked: u.checked });
    editor.view.dispatch(tr);
  }
}

function ChildList({ items, title }: { items: Note[]; title: string }) {
  const { select } = useNotes();
  if (!items.length) return null;
  return (
    <div className="mt-6 border-t border-line pt-3">
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</div>
      {items.map((c) => (
        <button key={c.id} type="button" onClick={() => select(c.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13.5px] hover:bg-hover">
          <span className="w-5 text-center">
            <NoteIcon note={c} />
          </span>
          <span className="underline decoration-line underline-offset-4">{c.title || "Senza titolo"}</span>
        </button>
      ))}
    </div>
  );
}

function Backlinks({ note }: { note: Note }) {
  const { select } = useNotes();
  const notesMap = useHub((s) => s.notes);
  const projects = useHub((s) => s.projects);
  const [graph, setGraph] = useState(false);
  const everything = useMemo(() => list(notesMap), [notesMap]);
  const incoming = useMemo(() => backlinksOf(note.id, everything), [note.id, everything]);
  const outgoing = useMemo(() => linksOf(note).map((id) => notesMap[id]).filter(Boolean), [note, notesMap]);
  const Item = ({ n }: { n: Note }) => (
    <button type="button" onClick={() => select(n.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13.5px] hover:bg-hover">
      <span className="w-5 text-center">
        <NoteIcon note={n} />
      </span>
      <span className="min-w-0 flex-1 truncate underline decoration-line underline-offset-4">{n.title || "Senza titolo"}</span>
      {n.projectId && n.projectId !== note.projectId && <span className="shrink-0 text-[11.5px] text-faint">{projects[n.projectId]?.name}</span>}
    </button>
  );
  if (!incoming.length && !outgoing.length) return null;
  return (
    <div className="mt-6 border-t border-line pt-3" aria-label="Collegamenti">
      <div className="mb-1 flex items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Collegamenti in entrata</span>
        <span className="text-[11px] text-faint tabular">{incoming.length}</span>
        <button type="button" onClick={() => setGraph(true)} className="ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium text-accent hover:bg-hover">
          <Waypoints size={13} /> Grafo
        </button>
      </div>
      {incoming.length ? incoming.map((n) => <Item key={n.id} n={n} />) : <div className="px-2 py-1 text-[12.5px] text-faint">Nessuna pagina rimanda qui.</div>}
      {outgoing.length > 0 && (
        <>
          <div className="mb-1 mt-3 flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Collegamenti in uscita</span>
            <span className="text-[11px] text-faint tabular">{outgoing.length}</span>
          </div>
          {outgoing.map((n) => (
            <Item key={n.id} n={n} />
          ))}
        </>
      )}
      {graph && <NoteGraph notes={everything} focusId={note.id} title={note.title || "Senza titolo"} onOpen={(id) => (setGraph(false), select(id))} onClose={() => setGraph(false)} />}
    </div>
  );
}

function PageView({ note }: { note: Note }) {
  const { all, create, select } = useNotes();
  const tasks = useHub((s) => s.tasks);
  const projects = useHub((s) => s.projects);
  const update = useHub((s) => s.updateNote);
  const addTask = useHub((s) => s.addTask);
  const ctx = useParseContext();
  const [editor, setEditor] = useState<Editor | null>(null);
  const linkCtx = useMemo(() => ({ open: select }), [select]);
  const [openTodos, setOpenTodos] = useState(0);
  const [zoom, setZoomState] = useState(() => {
    const z = Number(localStorage.getItem("ph-note-zoom"));
    return z >= 0.5 && z <= 2 ? z : 1;
  });
  const setZoom = (z: number) => {
    const v = Math.round(Math.min(2, Math.max(0.5, z)) * 100) / 100;
    setZoomState(v);
    try {
      localStorage.setItem("ph-note-zoom", String(v));
    } catch {
      /* solo interfaccia */
    }
  };
  const scrollRef = useRef<HTMLDivElement>(null);
  const [find, setFind] = useState<{ initial: string; key: number } | null>(null);
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;
  const openFind = () => {
    const ed = editorRef.current;
    const { from, to, empty } = ed?.state.selection ?? { from: 0, to: 0, empty: true };
    const sel = ed && !empty ? ed.state.doc.textBetween(from, to, " ").slice(0, 100) : "";
    setFind((f) => ({ initial: sel.includes("\n") ? "" : sel || (f?.initial ?? ""), key: (f?.key ?? 0) + 1 }));
  };
  const openFindRef = useRef(openFind);
  openFindRef.current = openFind;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Ctrl+rotella: zoom del testo (listener non passivo per bloccare lo zoom della finestra)
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom(nextZoom(zoomRef.current, e.deltaY < 0 ? 1 : -1));
    };
    const key = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "f" && !e.shiftKey) {
        e.preventDefault();
        openFindRef.current();
        return;
      }
      if (e.key.toLowerCase() === "h" && !e.shiftKey) {
        // Ctrl+H: trova e sostituisci, come in Word
        e.preventDefault();
        openFindRef.current();
        return;
      }
      if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd") (e.preventDefault(), setZoom(nextZoom(zoomRef.current, 1)));
      else if (e.key === "-" || e.code === "NumpadSubtract") (e.preventDefault(), setZoom(nextZoom(zoomRef.current, -1)));
      else if (e.key === "0" || e.code === "Numpad0") (e.preventDefault(), setZoom(1));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    return () => {
      el.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const doc = useMemo(() => (note.doc ?? (note.body ? textToDoc(note.body) : undefined)) as PMNode | undefined, [note.doc, note.body]);
  const children = all.filter((n) => n.parentId === note.id).sort(sortPages);
  const linked = note.taskIds.map((id) => tasks[id]).filter(Boolean);
  const project = note.projectId ? projects[note.projectId] : undefined;

  const countTodos = useCallback((ed: Editor) => {
    let n = 0;
    ed.state.doc.descendants((node) => {
      if (node.type.name === "taskItem" && !node.attrs.checked && !node.attrs.taskId && node.textContent.trim()) n++;
    });
    setOpenTodos(n);
  }, []);

  useEffect(() => {
    if (!editor) return;
    countTodos(editor);
    const h = () => countTodos(editor);
    editor.on("update", h);
    return () => {
      editor.off("update", h);
    };
  }, [editor, countTodos]);

  // stato delle attività → spunte nella pagina
  useEffect(() => {
    if (editor && !editor.isDestroyed) syncLinkedItems(editor, tasks, false);
  }, [tasks, editor]);

  const [exporting, setExporting] = useState(false);
  const exportAs = async (kind: "docx" | "pdf") => {
    if (exporting) return;
    setExporting(true);
    try {
      const json = ((editor?.getJSON() as PMNode) ?? doc ?? { type: "doc", content: [] }) as PMNode;
      const { noteToDocx, noteToPdf } = await import("../lib/noteExport");
      const blob = kind === "docx" ? await noteToDocx(note.title, json) : await noteToPdf(note.title, json);
      const name = (note.title || "pagina").replace(/[<>:"/\\|?*]/g, "_");
      if (await backend().exportBinary(name, await fileToBase64(blob), kind, kind === "docx" ? "Documento Word" : "PDF")) toast("success", kind === "docx" ? "Pagina esportata in Word" : "Pagina esportata in PDF");
    } catch (e) {
      toast("error", asHubError(e).message);
    } finally {
      setExporting(false);
    }
  };

  const extractTasks = async () => {
    if (!editor) return;
    const items: { pos: number; text: string }[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "taskItem" && !node.attrs.checked && !node.attrs.taskId && node.textContent.trim()) items.push({ pos, text: node.firstChild?.textContent ?? node.textContent });
    });
    const created: { pos: number; id: string }[] = [];
    for (const it of items) {
      const parsed = parseCapture(it.text, { ...ctx, today: new Date() });
      const t = await addTask({ ...taskFromParsed(parsed, { projectId: note.projectId, categoryId: project?.categoryId }), title: parsed.title || it.text, notes: `Dalla pagina «${note.title || "Senza titolo"}»` });
      if (t) created.push({ pos: it.pos, id: t.id });
    }
    if (!created.length) return;
    const tr = editor.state.tr;
    for (const c of created) tr.setNodeMarkup(c.pos, undefined, { ...editor.state.doc.nodeAt(c.pos)!.attrs, taskId: c.id });
    editor.view.dispatch(tr);
    await update(note.id, { taskIds: [...note.taskIds, ...created.map((c) => c.id)] });
    toast("success", `${created.length} ${created.length === 1 ? "attività creata" : "attività create"} dalla pagina`);
  };

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto">
      {find && editor && (
        <div className="sticky top-0 z-30 h-0">
          <div className="absolute right-6 top-3">
            <FindBar editor={editor} initial={find.initial} focusKey={find.key} onClose={() => setFind(null)} />
          </div>
        </div>
      )}
      <div className="mx-auto px-12 pb-16 pt-6" style={{ maxWidth: Math.max(820, Math.round(820 * zoom)) }}>
        <NoteHeader
          note={note}
          onTitleEnter={() => {
            if (!editor) return;
            // focus immediato (il comando focus di tiptap aspetta il frame successivo e i primi tasti andrebbero persi)
            editor.view.focus();
            editor.commands.focus("start");
          }}
          actions={
            openTodos > 0 && (
              <Button size="sm" onClick={extractTasks} title="Crea un'attività per ogni voce di checklist non spuntata">
                <ListChecks size={13} /> Crea {openTodos} attività
              </Button>
            )
          }
          extraMenu={(close) => (
            <>
              <MenuItem icon={<Plus size={14} />} onClick={() => (close(), create(note))}>
                Aggiungi sottopagina
              </MenuItem>
              <MenuItem
                icon={<Download size={14} />}
                onClick={async () => {
                  close();
                  const md = docToMarkdown((editor?.getJSON() as PMNode) ?? doc, note.title);
                  const name = `${(note.title || "pagina").replace(/[<>:"/\\|?*]/g, "_")}.md`;
                  try {
                    if (await backend().exportText(name, md)) toast("success", "Pagina esportata in Markdown");
                  } catch (e) {
                    toast("error", asHubError(e).message);
                  }
                }}
              >
                Esporta in Markdown
              </MenuItem>
              <MenuItem icon={<FileType2 size={14} />} onClick={() => (close(), exportAs("docx"))}>
                Esporta in Word (.docx)
              </MenuItem>
              <MenuItem icon={<FileDown size={14} />} onClick={() => (close(), exportAs("pdf"))}>
                Esporta in PDF
              </MenuItem>
              <div className="my-1 border-t border-line" />
            </>
          )}
        >
          <div className="mb-5 mt-3 flex flex-wrap items-center gap-2 border-b border-line pb-4 text-[12.5px]">
            <Select value={note.kind} onChange={(e) => update(note.id, { kind: e.target.value as Note["kind"] })} className="h-7 w-32 text-[12px]">
              {Object.entries(KIND_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
            <Input
              key={note.id + note.tags.join()}
              defaultValue={note.tags.join(", ")}
              placeholder="Tag, separati da virgola"
              className="h-7 w-56 text-[12px]"
              onBlur={(e) => {
                const tags = e.target.value
                  .split(",")
                  .map((t) => t.trim().replace(/^#/, ""))
                  .filter(Boolean);
                if (tags.join() !== note.tags.join()) update(note.id, { tags });
              }}
            />
            <span className="ml-auto text-[11px] text-faint">
              modificata {relativeDay(note.updatedAt.slice(0, 10), todayISO()).toLowerCase()} {note.updatedAt.slice(11, 16)}
            </span>
          </div>
        </NoteHeader>

        <NoteLinkContext.Provider value={linkCtx}>
        <RichEditor
          key={note.id}
          ownerId={note.id}
          doc={doc}
          toolbar
          zoom={zoom}
          onSearch={openFind}
          onReady={setEditor}
          onChange={(json, text) => {
            update(note.id, { doc: json, body: text.trim() });
            if (editor) syncLinkedItems(editor, useHub.getState().tasks, true);
          }}
        />
        </NoteLinkContext.Provider>

        <ChildList items={children} title="Sottopagine" />
        <Backlinks note={note} />
        <div className="glass sticky bottom-3 z-10 ml-auto mt-6 flex w-fit items-center gap-0.5 rounded-full border border-line px-1 py-0.5 text-muted shadow-sm" aria-label="Zoom">
          <button type="button" aria-label="Riduci" title="Riduci (Ctrl+rotellina giù · Ctrl+-)" disabled={zoom <= 0.5} onClick={() => setZoom(nextZoom(zoom, -1))} className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-hover disabled:opacity-30">
            <ZoomOut size={13} />
          </button>
          <button type="button" title="Ripristina al 100% (Ctrl+0)" onClick={() => setZoom(1)} className="h-6 min-w-11 rounded-full px-1 text-[11.5px] tabular-nums hover:bg-hover">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" aria-label="Ingrandisci" title="Ingrandisci (Ctrl+rotellina su · Ctrl++)" disabled={zoom >= 2} onClick={() => setZoom(nextZoom(zoom, 1))} className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-hover disabled:opacity-30">
            <ZoomIn size={13} />
          </button>
        </div>
        {linked.length > 0 && (
          <div className="mt-6 border-t border-line pt-3">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Attività collegate</div>
            {linked.map((t) => (
              <TaskRow key={t.id} task={t} compact />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ cartella

function FolderView({ note }: { note: Note }) {
  const { all, select, move, attachFiles } = useNotes();
  const children = all.filter((n) => n.parentId === note.id).sort(sortPages);
  const drop = useDropTarget(
    (id) => move(id, { parentId: note.id }),
    (files) => attachFiles(files, note),
    (id) => !!id && canMoveInto(id, note.id, all),
  );
  return (
    <div className="relative h-full overflow-y-auto" {...drop.props}>
      <div className="mx-auto max-w-[820px] px-12 pb-16 pt-6">
        <NoteHeader note={note}>
          <div className="mb-5 mt-3 flex flex-wrap items-center gap-2 border-b border-line pb-4">
            <Menu width={220} trigger={(open) => <Button size="sm" variant="primary" onClick={open}><Plus size={13} /> Aggiungi</Button>}>
              {(close) => <AddMenuItems parent={note} close={close} />}
            </Menu>
            <span className="text-[12px] text-faint">
              {children.length} {children.length === 1 ? "elemento" : "elementi"} · trascina qui pagine, cartelle, PDF o email
            </span>
          </div>
        </NoteHeader>
        {children.length === 0 ? (
          <div className="rounded-xl border-2 border-dashed border-line px-6 py-12 text-center text-[13px] text-muted">
            Cartella vuota. Aggiungi una pagina, una sottocartella o trascina qui un PDF o un'email (.eml, .msg).
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
            {children.map((c) => (
              <button
                key={c.id}
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_TYPE, c.id);
                  dragging.id = c.id;
                }}
                onDragEnd={() => (dragging.id = null)}
                onClick={() => select(c.id)}
                className="card flex flex-col items-start gap-2 p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <span className="text-[26px] leading-none">
                  <NoteIcon note={c} size={24} />
                </span>
                <span className="w-full truncate text-[13.5px] font-medium">{c.title || "Senza titolo"}</span>
                <span className="line-clamp-2 text-[11.5px] text-muted">
                  {isFolder(c) ? `${all.filter((n) => n.parentId === c.id).length} elementi` : isPdfNote(c) ? `PDF ${formatSize(c.file?.size)}${c.annotations?.length ? ` · ${c.annotations.length} annotazioni` : ""}` : isEmailNote(c) ? [c.email?.from, c.email?.date ? new Date(c.email.date).toLocaleDateString("it-IT") : ""].filter(Boolean).join(" · ") || "Email" : c.body || "Pagina vuota"}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      {drop.over && <div className="pointer-events-none absolute inset-3 rounded-2xl border-2 border-dashed border-accent bg-accent-soft/40" />}
    </div>
  );
}

// ------------------------------------------------------------------ spazio di lavoro (albero + vista)

/** Importa PDF ed email (.eml, .msg) come elementi degli appunti. Restituisce l'ultimo creato. */
export async function importNoteFiles(files: File[], dest: { parentId?: string; projectId?: string }): Promise<Note | null> {
  const { addNote, updateNote } = useHub.getState();
  const pdfs = files.filter((f) => isPdf({ name: f.name, mime: f.type }) || isEmailFile(f));
  if (!pdfs.length) {
    if (files.length) toast("error", "Qui si possono trascinare PDF ed email (.eml, .msg). Le immagini vanno incollate dentro una pagina");
    return null;
  }
  let last: Note | null = null;
  try {
    let emails = 0;
    for (const f of pdfs) {
      const where = { ...dest, order: Date.now() };
      let n: Note | null;
      if (isEmailFile(f)) {
        // intestazione letta subito: serve per titolo, elenco e ricerca
        const { parseEmail, formatAddress } = await import("../lib/email");
        let meta: Note["email"] = { subject: f.name.replace(/\.(eml|msg)$/i, "") };
        let body = "";
        try {
          const m = await parseEmail(await f.arrayBuffer(), f.name);
          meta = { subject: m.subject || meta.subject, from: formatAddress(m.from) || undefined, to: m.to.map(formatAddress).join(", ") || undefined, date: m.date, attachments: m.attachments.filter((a) => !a.inline).length };
          body = (m.text ?? (m.html ? new DOMParser().parseFromString(m.html, "text/html").body.textContent ?? "" : "")).replace(/\s+/g, " ").trim().slice(0, 4000);
        } catch {
          toast("error", `«${f.name}» non sembra un'email leggibile: la salvo comunque`);
        }
        n = await addNote({ ...where, title: meta.subject || f.name, kind: "email", email: meta, body, icon: undefined });
        emails++;
      } else n = await addNote({ ...where, title: f.name.replace(/\.pdf$/i, ""), kind: "pdf", annotations: [] });
      if (!n) continue;
      const [att] = await saveFiles(n.id, [f]);
      await updateNote(n.id, { file: { target: att.target, name: att.name, size: att.size } });
      last = n;
    }
    if (last) {
      const docs = pdfs.length - emails;
      toast("success", [emails ? (emails === 1 ? "1 email aggiunta" : `${emails} email aggiunte`) : "", docs ? (docs === 1 ? "1 PDF aggiunto" : `${docs} PDF aggiunti`) : ""].filter(Boolean).join(" e "));
    }
  } catch (e) {
    toast("error", asHubError(e).message);
  }
  return last;
}

/** Anteprima del risultato: dove compare il testo cercato (anche dentro PDF e allegati delle email). */
function resultSnippet(n: Note, q: string): string {
  const terms = norm(q).split(/\s+/).filter(Boolean);
  const inBody = snippetAround(n.body || "", terms);
  if (inBody) return inBody;
  const inFile = n.fulltext ? snippetAround(n.fulltext, terms) : null;
  if (inFile) {
    const m = /\[Allegato: ([^\]]+)\]/g;
    let att: string | null = null;
    const at = norm(n.fulltext!).indexOf(terms.find((t) => norm(n.fulltext!).includes(t)) ?? "");
    for (let x = m.exec(n.fulltext!); x && x.index < at; x = m.exec(n.fulltext!)) att = x[1];
    return `${att ? `📎 ${att}` : n.kind === "pdf" ? "📄 Nel PDF" : "✉️ Nell'email"}: ${inFile}`;
  }
  return n.body || "—";
}

export function NotesWorkspace({ projectId, selectedId, onSelect, hideTree }: { projectId?: string; selectedId?: string; onSelect: (id: string) => void; /** l'albero è già mostrato altrove (Esplora del progetto) */ hideTree?: boolean }) {
  const notes = useHub((s) => s.notes);
  const projects = useHub((s) => s.projects);
  const addNote = useHub((s) => s.addNote);
  const updateNote = useHub((s) => s.updateNote);
  const removeItem = useHub((s) => s.remove);
  const confirm = useUi((s) => s.confirm);
  const expanded = useExpanded();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const everything = useMemo(() => list(notes), [notes]);
  // nella pagina di un progetto compaiono anche gli appunti dei sottoprogetti
  const scope = useMemo(() => (projectId ? withDescendants(projectId, projects) : null), [projectId, projects]);
  const all = useMemo(() => everything.filter((n) => !scope || (n.projectId && scope.includes(n.projectId))), [everything, scope]);
  const current = selectedId ? notes[selectedId] : undefined;

  const actions: NotesActions = {
    all,
    select: onSelect,
    async create(parent, inProject, kind = "note") {
      if (parent) expanded.toggle(parent.id, true);
      const n = await addNote({ title: kind === "folder" ? "Nuova cartella" : "", kind, parentId: parent?.id, projectId: parent ? parent.projectId : (inProject ?? projectId), order: Date.now() });
      if (n) onSelect(n.id);
    },
    async attachFiles(files, parent, inProject) {
      if (parent) expanded.toggle(parent.id, true);
      setBusy(true);
      try {
        const last = await importNoteFiles(files, { parentId: parent?.id, projectId: parent ? parent.projectId : (inProject ?? projectId) });
        if (last) onSelect(last.id);
      } finally {
        setBusy(false);
      }
    },
    async move(id, dest) {
      const patches = movePatches(id, dest, everything);
      if (!patches.length) return toast("error", "Non si può spostare un elemento dentro sé stesso o in un PDF");
      const cur = notes[id];
      if (cur && (cur.parentId ?? "") === (dest.parentId ?? "") && (dest.parentId || (cur.projectId ?? "") === (dest.projectId ?? ""))) return;
      for (const p of patches) await updateNote(p.id, p.patch);
      const target = dest.parentId ? notes[dest.parentId]?.title || "cartella" : dest.projectId ? (projects[dest.projectId]?.name ?? "progetto") : "Appunti";
      toast("success", `Spostato in «${target}»`);
    },
    async remove(note) {
      const sub = descendants(note.id, everything);
      const what = isFolder(note) ? "la cartella" : isPdfNote(note) ? "il PDF" : isEmailNote(note) ? "l'email" : "la pagina";
      if (sub.length && !(await confirm({ title: `Eliminare ${what}?`, message: `Verranno spostati nel cestino anche ${sub.length} elementi contenuti.`, confirmLabel: "Elimina", danger: true }))) return;
      for (const s of sub.reverse()) await removeItem("notes", s.id);
      await removeItem("notes", note.id, isFolder(note) ? "Cartella" : isPdfNote(note) ? "PDF" : isEmailNote(note) ? "Email" : "Pagina");
      onSelect(note.parentId ?? "");
    },
  };

  const results = useMemo(() => {
    const terms = norm(q).split(/\s+/).filter(Boolean);
    if (!terms.length) return null;
    return all.filter((n) => terms.every((t) => norm(`${n.title} ${n.body} ${n.tags.join(" ")} ${n.email?.from ?? ""} ${n.email?.to ?? ""} ${(n.annotations ?? []).map((a) => a.text ?? "").join(" ")} ${n.fulltext ?? ""}`).includes(t))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [all, q]);

  const roots = (pid?: string) => all.filter((n) => (!n.parentId || !notes[n.parentId]) && (n.projectId ?? "") === (pid ?? "")).sort(sortPages);
  const pinned = all.filter((n) => n.pinned);
  const baseDepth = projectId && projects[projectId] ? projectAncestors(projects[projectId], projects).length : 0;
  const projectGroups = (scope ? projectTree(projects).filter((t) => scope.includes(t.project.id) && t.project.id !== projectId) : projectTree(projects, (p) => p.status !== "archived" || all.some((n) => n.projectId === p.id))).map((t) => ({ ...t.project, depth: scope ? t.depth - baseDepth - 1 : t.depth }));

  const renderRoots = (items: Note[]) => items.map((n) => <TreeNode key={n.id} note={n} depth={0} selected={selectedId} expanded={expanded} />);

  return (
    <NotesCtx.Provider value={actions}>
      <div className="flex h-full min-h-0">
        <div className={clsx("w-72 shrink-0 flex-col border-r border-line bg-panel", hideTree ? "hidden" : "flex")}>
          <div className="flex gap-1.5 p-3">
            <div className="relative flex-1">
              <Search size={13} className="absolute left-2.5 top-2.5 text-faint" />
              <Input placeholder="Cerca negli appunti" value={q} onChange={(e) => setQ(e.target.value)} className="pl-7" />
            </div>
            <IconButton title="Nuova pagina" className="h-8 w-8 border border-line" onClick={() => actions.create()}>
              <Plus size={15} />
            </IconButton>
            <IconButton title="Nuova cartella" className="h-8 w-8 border border-line" onClick={() => actions.create(undefined, undefined, "folder")}>
              <FolderPlus size={15} />
            </IconButton>
            <IconButton title="Grafo dei collegamenti" className="h-8 w-8 border border-line" onClick={() => setGraphOpen(true)}>
              <Waypoints size={15} />
            </IconButton>
          </div>
          {graphOpen && <NoteGraph notes={all} focusId={selectedId} title={projectId ? (projects[projectId]?.name ?? "Progetto") : "Tutti gli appunti"} onOpen={(id) => (setGraphOpen(false), onSelect(id))} onClose={() => setGraphOpen(false)} />}
          <div className="flex-1 overflow-y-auto px-2 pb-3" role="tree" aria-label="Appunti">
            {results ? (
              results.length === 0 ? (
                <div className="px-3 py-6 text-center text-[12.5px] text-faint">Nessun appunto trovato.</div>
              ) : (
                results.map((n) => (
                  <button key={n.id} type="button" onClick={() => onSelect(n.id)} className={clsx("mb-0.5 flex w-full flex-col rounded-md px-2.5 py-1.5 text-left", selectedId === n.id ? "bg-accent-soft" : "hover:bg-hover")}>
                    <span className="flex items-center gap-1.5 truncate text-[13px] font-medium">
                      <NoteIcon note={n} /> {n.title || "Senza titolo"}
                    </span>
                    <span className="line-clamp-2 text-[11.5px] text-muted">{resultSnippet(n, q)}</span>
                  </button>
                ))
              )
            ) : (
              <>
                {!projectId && pinned.length > 0 && (
                  <>
                    <div className="px-2 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-faint">In evidenza</div>
                    {pinned.sort(sortPages).map((n) => (
                      <div key={"pin" + n.id} role="button" tabIndex={0} onClick={() => onSelect(n.id)} className={clsx("flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px]", selectedId === n.id ? "bg-accent-soft text-accent" : "hover:bg-hover")}>
                        <span className="w-5 text-center">
                          <NoteIcon note={n} />
                        </span>
                        <span className="truncate">{n.title || "Senza titolo"}</span>
                      </div>
                    ))}
                  </>
                )}
                <SectionHeader label={projectId ? "Appunti del progetto" : "Appunti"} projectId={projectId} />
                {renderRoots(roots(projectId))}
                {roots(projectId).length === 0 && (
                  <button type="button" onClick={() => actions.create()} className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-[12.5px] text-muted hover:bg-hover">
                    <Plus size={13} /> Nuova pagina
                  </button>
                )}
                {projectGroups.map((p) => (
                  <div key={p.id}>
                    <SectionHeader label={p.name} projectId={p.id} color={p.color} depth={p.depth} />
                    {renderRoots(roots(p.id))}
                    {roots(p.id).length === 0 && <div className="px-3 pb-1 text-[11.5px] text-faint">Vuoto · trascina qui</div>}
                  </div>
                ))}
              </>
            )}
          </div>
          {busy && (
            <div className="flex items-center gap-2 border-t border-line px-3 py-2 text-[12px] text-muted">
              <Loader2 size={13} className="animate-spin" /> Salvataggio dei file…
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 bg-panel">
          {current ? (
            isFolder(current) ? (
              <FolderView key={current.id} note={current} />
            ) : isEmailNote(current) ? (
              <Suspense fallback={<div className="flex h-full items-center justify-center text-muted"><Loader2 className="animate-spin" /></div>}>
                <EmailView key={current.id} note={current} header={(extra) => <NoteHeader note={current} extraMenu={extra} />} onAddFiles={(files) => actions.attachFiles(files, current.parentId ? notes[current.parentId] : undefined, current.projectId)} />
              </Suspense>
            ) : isPdfNote(current) ? (
              <Suspense fallback={<div className="flex h-full items-center justify-center text-muted"><Loader2 className="animate-spin" /></div>}>
                <PdfView key={current.id} note={current} header={(extra) => <NoteHeader note={current} extraMenu={extra} />} />
              </Suspense>
            ) : (
              <PageView key={current.id} note={current} />
            )
          ) : (
            <EmptyState
              icon={<NotebookPen size={30} />}
              title="Seleziona un appunto o creane uno nuovo"
              text="Pagine, cartelle, PDF annotabili ed email (.eml, .msg). Trascina gli elementi nell'albero per spostarli tra cartelle e progetti; premi «/» nell'editor per titoli, checklist, tabelle e immagini."
              action={
                <Button variant="primary" onClick={() => actions.create()}>
                  <Plus size={14} /> Nuova pagina
                </Button>
              }
            />
          )}
        </div>
      </div>
    </NotesCtx.Provider>
  );
}

export function NotesPage() {
  const routeId = useUi((s) => (s.route.page === "notes" ? s.route.id : undefined));
  const navigate = useUi((s) => s.navigate);
  const notes = useHub((s) => s.notes);
  const notepadId = useHub((s) => s.settings.notepadNoteId);
  const addNote = useHub((s) => s.addNote);
  // senza un elemento scelto si apre l'ultima pagina modificata: gli appunti sono subito lì
  const fallback = useMemo(() => {
    const all = list(notes)
      .filter((n) => n.kind !== "folder")
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return all[0]?.id ?? (notepadId && notes[notepadId] ? notepadId : undefined);
  }, [notes, notepadId]);
  const selected = routeId ?? fallback;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-10 pb-4 pt-8">
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] font-bold tracking-tight">Appunti</h1>
          <div className="mt-0.5 text-[13.5px] text-muted">Pagine, cartelle, PDF ed email. Trascina per riordinare tra cartelle e progetti.</div>
        </div>
        <Button
          variant="primary"
          onClick={async () => {
            const n = await addNote({ title: "", order: Date.now() });
            if (n) navigate({ page: "notes", id: n.id });
          }}
        >
          <Plus size={15} /> Nuovo appunto
        </Button>
      </div>
      <div className="card mx-10 mb-8 min-h-0 flex-1 overflow-hidden">
        <NotesWorkspace selectedId={selected} onSelect={(id) => navigate({ page: "notes", id: id || undefined })} />
      </div>
    </div>
  );
}

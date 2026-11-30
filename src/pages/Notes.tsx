import clsx from "clsx";
import type { Editor } from "@tiptap/core";
import { ChevronDown, ChevronRight, Download, FileText, FolderKanban, ListChecks, MoreHorizontal, NotebookPen, Pin, Plus, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RichEditor } from "../components/editor/RichEditor";
import { useParseContext } from "../components/hooks";
import { taskFromParsed } from "../components/QuickAdd";
import { TaskRow } from "../components/TaskRow";
import { Button, EmptyState, IconButton, Input, Menu, MenuItem, Select } from "../components/ui";
import { relativeDay, todayISO } from "../core/dates";
import { docToMarkdown, textToDoc, type PMNode } from "../core/markdown";
import { parseCapture } from "../core/parser";
import { norm } from "../core/search";
import type { Note } from "../core/types";
import { asHubError, backend } from "../lib/backend";
import { list, useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";

const KIND_LABEL: Record<Note["kind"], string> = { note: "Nota", meeting: "Riunione", reference: "Riferimento" };
const ICONS = ["📄", "📝", "📌", "💡", "📚", "🗂️", "🧠", "🎯", "🛠️", "🔒", "🔥", "🧪", "📊", "🗓️", "✅", "⚠️", "💬", "🌍", "✈️", "🏠", "🎓", "💼", "🧾", "⭐"];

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

const sortPages = (a: Note, b: Note) => Number(b.pinned) - Number(a.pinned) || (a.order ?? 0) - (b.order ?? 0) || (a.title || "~").localeCompare(b.title || "~", "it");

function TreeNode({ note, all, depth, selected, onSelect, onCreate, expanded }: { note: Note; all: Note[]; depth: number; selected?: string; onSelect: (id: string) => void; onCreate: (parent: Note) => void; expanded: ReturnType<typeof useExpanded> }) {
  const children = all.filter((n) => n.parentId === note.id).sort(sortPages);
  const isOpen = expanded.open.has(note.id);
  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(note.id)}
        onKeyDown={(e) => e.key === "Enter" && onSelect(note.id)}
        className={clsx("group flex h-7 cursor-default items-center gap-1 rounded-md pr-1 text-[13px]", selected === note.id ? "bg-accent-soft font-medium text-accent" : "hover:bg-hover")}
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
        <span className="w-5 shrink-0 text-center text-[13px]">{note.icon ?? <FileText size={13} className="inline text-muted" />}</span>
        <span className="flex-1 truncate">{note.title || "Senza titolo"}</span>
        {note.pinned && <Pin size={11} className="shrink-0 text-accent" />}
        <button
          type="button"
          title="Aggiungi sottopagina"
          aria-label="Aggiungi sottopagina"
          onClick={(e) => {
            e.stopPropagation();
            expanded.toggle(note.id, true);
            onCreate(note);
          }}
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted opacity-0 hover:bg-panel-2 group-hover:opacity-100"
        >
          <Plus size={13} />
        </button>
      </div>
      {isOpen && children.map((c) => <TreeNode key={c.id} note={c} all={all} depth={depth + 1} selected={selected} onSelect={onSelect} onCreate={onCreate} expanded={expanded} />)}
    </>
  );
}

// ------------------------------------------------------------------ pagina

function ancestors(note: Note, map: Record<string, Note>): Note[] {
  const out: Note[] = [];
  let cur = note.parentId ? map[note.parentId] : undefined;
  let guard = 0;
  while (cur && guard++ < 20) {
    out.unshift(cur);
    cur = cur.parentId ? map[cur.parentId] : undefined;
  }
  return out;
}

function descendants(id: string, all: Note[]): Note[] {
  const kids = all.filter((n) => n.parentId === id);
  return kids.flatMap((k) => [k, ...descendants(k.id, all)]);
}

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

function PageView({ note, onNavigate, onCreateChild }: { note: Note; onNavigate: (id: string) => void; onCreateChild: (parent: Note) => void }) {
  const notes = useHub((s) => s.notes);
  const tasks = useHub((s) => s.tasks);
  const projects = useHub((s) => s.projects);
  const update = useHub((s) => s.updateNote);
  const remove = useHub((s) => s.remove);
  const addTask = useHub((s) => s.addTask);
  const navigate = useUi((s) => s.navigate);
  const confirm = useUi((s) => s.confirm);
  const ctx = useParseContext();
  const [title, setTitle] = useState(note.title);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [openTodos, setOpenTodos] = useState(0);
  const all = useMemo(() => list(notes), [notes]);
  const doc = useMemo(() => (note.doc ?? (note.body ? textToDoc(note.body) : undefined)) as PMNode | undefined, [note.doc, note.body]);
  const children = all.filter((n) => n.parentId === note.id).sort(sortPages);
  const crumbs = ancestors(note, notes);
  const linked = note.taskIds.map((id) => tasks[id]).filter(Boolean);
  const project = note.projectId ? projects[note.projectId] : undefined;

  useEffect(() => setTitle(note.title), [note.id, note.title]);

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

  const deletePage = async () => {
    const sub = descendants(note.id, all);
    if (sub.length && !(await confirm({ title: "Eliminare la pagina?", message: `Verranno spostate nel cestino anche ${sub.length} sottopagine.`, confirmLabel: "Elimina", danger: true }))) return;
    for (const s of sub.reverse()) await remove("notes", s.id);
    await remove("notes", note.id, "Pagina");
    onNavigate(note.parentId ?? "");
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[820px] px-12 pb-16 pt-6">
        <div className="mb-6 flex items-center gap-1 text-[12px] text-muted">
          {project && (
            <button type="button" className="flex items-center gap-1 rounded px-1 hover:bg-hover" onClick={() => navigate({ page: "project", id: project.id })}>
              <FolderKanban size={12} /> {project.name}
            </button>
          )}
          {crumbs.map((c) => (
            <span key={c.id} className="flex items-center gap-1">
              {(project || crumbs[0] !== c) && <span className="text-faint">/</span>}
              <button type="button" className="rounded px-1 hover:bg-hover" onClick={() => onNavigate(c.id)}>
                {c.icon} {c.title || "Senza titolo"}
              </button>
            </span>
          ))}
          <div className="flex-1" />
          {openTodos > 0 && (
            <Button size="sm" onClick={extractTasks} title="Crea un'attività per ogni voce di checklist non spuntata">
              <ListChecks size={13} /> Crea {openTodos} {openTodos === 1 ? "attività" : "attività"}
            </Button>
          )}
          <IconButton title={note.pinned ? "Togli da in evidenza" : "Metti in evidenza"} onClick={() => update(note.id, { pinned: !note.pinned })} className={note.pinned ? "text-accent" : ""}>
            <Pin size={14} />
          </IconButton>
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
                <MenuItem icon={<Plus size={14} />} onClick={() => (close(), onCreateChild(note))}>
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
                <div className="px-2 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Sposta sotto</div>
                <div className="max-h-48 overflow-y-auto">
                  <MenuItem onClick={() => (close(), update(note.id, { parentId: undefined }))}>— Nessuna pagina (livello principale)</MenuItem>
                  {all
                    .filter((n) => n.id !== note.id && !descendants(note.id, all).some((d) => d.id === n.id) && (n.projectId ?? "") === (note.projectId ?? ""))
                    .sort(sortPages)
                    .map((n) => (
                      <MenuItem key={n.id} onClick={() => (close(), update(note.id, { parentId: n.id }))}>
                        {n.icon ?? "📄"} {n.title || "Senza titolo"}
                      </MenuItem>
                    ))}
                </div>
                <div className="my-1 border-t border-line" />
                <MenuItem danger icon={<Trash2 size={14} />} onClick={() => (close(), deletePage())}>
                  Elimina pagina
                </MenuItem>
              </>
            )}
          </Menu>
        </div>

        <Menu
          width={268}
          trigger={(open) => (
            <button type="button" onClick={open} title="Cambia icona" className="mb-2 flex h-14 w-14 items-center justify-center rounded-lg text-[40px] leading-none hover:bg-hover">
              {note.icon ?? <FileText size={36} className="text-faint" />}
            </button>
          )}
        >
          {(close) => (
            <div className="p-1">
              <div className="grid grid-cols-8 gap-0.5">
                {ICONS.map((i) => (
                  <button key={i} type="button" className="h-8 rounded text-[18px] hover:bg-hover" onClick={() => (update(note.id, { icon: i }), close())}>
                    {i}
                  </button>
                ))}
              </div>
              <button type="button" className="mt-1 w-full rounded px-2 py-1 text-left text-[12px] text-muted hover:bg-hover" onClick={() => (update(note.id, { icon: undefined }), close())}>
                Rimuovi icona
              </button>
            </div>
          )}
        </Menu>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title !== note.title && update(note.id, { title })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.target as HTMLInputElement).blur();
              editor?.commands.focus("start");
            }
          }}
          placeholder="Senza titolo"
          className="w-full bg-transparent text-[34px] font-bold leading-tight tracking-tight outline-none placeholder:text-faint/70"
          aria-label="Titolo della pagina"
        />
        <div className="mb-5 mt-3 flex flex-wrap items-center gap-2 border-b border-line pb-4 text-[12.5px]">
          <Select value={note.kind} onChange={(e) => update(note.id, { kind: e.target.value as Note["kind"] })} className="h-7 w-32 text-[12px]">
            {Object.entries(KIND_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Select value={note.projectId ?? ""} onChange={(e) => update(note.id, { projectId: e.target.value || undefined, parentId: undefined })} className="h-7 w-56 text-[12px]">
            <option value="">Nessun progetto</option>
            {list(projects)
              .filter((p) => p.status !== "archived" || p.id === note.projectId)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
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
          <span className="ml-auto text-[11px] text-faint">modificata {relativeDay(note.updatedAt.slice(0, 10), todayISO()).toLowerCase()} {note.updatedAt.slice(11, 16)}</span>
        </div>

        <RichEditor
          key={note.id}
          ownerId={note.id}
          doc={doc}
          onReady={setEditor}
          onChange={(json, text) => {
            update(note.id, { doc: json, body: text.trim() });
            if (editor) syncLinkedItems(editor, useHub.getState().tasks, true);
          }}
        />

        {children.length > 0 && (
          <div className="mt-6 border-t border-line pt-3">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Sottopagine</div>
            {children.map((c) => (
              <button key={c.id} type="button" onClick={() => onNavigate(c.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13.5px] hover:bg-hover">
                <span className="w-5 text-center">{c.icon ?? "📄"}</span>
                <span className="underline decoration-line underline-offset-4">{c.title || "Senza titolo"}</span>
              </button>
            ))}
          </div>
        )}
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

// ------------------------------------------------------------------ spazio di lavoro (albero + pagina)

export function NotesWorkspace({ projectId, selectedId, onSelect }: { projectId?: string; selectedId?: string; onSelect: (id: string) => void }) {
  const notes = useHub((s) => s.notes);
  const projects = useHub((s) => s.projects);
  const addNote = useHub((s) => s.addNote);
  const expanded = useExpanded();
  const [q, setQ] = useState("");
  const all = useMemo(() => list(notes).filter((n) => !projectId || n.projectId === projectId), [notes, projectId]);
  const current = selectedId ? notes[selectedId] : undefined;

  const create = async (parent?: Note, inProject?: string) => {
    const n = await addNote({ title: "", parentId: parent?.id, projectId: parent?.projectId ?? inProject ?? projectId, order: Date.now() });
    if (n) onSelect(n.id);
  };

  const results = useMemo(() => {
    const terms = norm(q).split(/\s+/).filter(Boolean);
    if (!terms.length) return null;
    return all.filter((n) => terms.every((t) => norm(`${n.title} ${n.body} ${n.tags.join(" ")}`).includes(t))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [all, q]);

  const roots = (pid?: string) => all.filter((n) => (!n.parentId || !notes[n.parentId]) && (n.projectId ?? "") === (pid ?? "")).sort(sortPages);
  const pinned = all.filter((n) => n.pinned);
  const projectGroups = projectId
    ? []
    : list(projects)
        .filter((p) => all.some((n) => n.projectId === p.id))
        .sort((a, b) => a.name.localeCompare(b.name));

  const renderRoots = (items: Note[]) => items.map((n) => <TreeNode key={n.id} note={n} all={all} depth={0} selected={selectedId} onSelect={onSelect} onCreate={(p) => create(p)} expanded={expanded} />);

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-72 shrink-0 flex-col border-r border-line bg-panel">
        <div className="flex gap-1.5 p-3">
          <div className="relative flex-1">
            <Search size={13} className="absolute left-2.5 top-2.5 text-faint" />
            <Input placeholder="Cerca nelle pagine" value={q} onChange={(e) => setQ(e.target.value)} className="pl-7" />
          </div>
          <IconButton title="Nuova pagina" className="h-8 w-8 border border-line" onClick={() => create()}>
            <Plus size={15} />
          </IconButton>
        </div>
        <div className="flex-1 overflow-y-auto px-2 pb-3">
          {results ? (
            results.length === 0 ? (
              <div className="px-3 py-6 text-center text-[12.5px] text-faint">Nessuna pagina trovata.</div>
            ) : (
              results.map((n) => (
                <button key={n.id} type="button" onClick={() => onSelect(n.id)} className={clsx("mb-0.5 flex w-full flex-col rounded-md px-2.5 py-1.5 text-left", selectedId === n.id ? "bg-accent-soft" : "hover:bg-hover")}>
                  <span className="truncate text-[13px] font-medium">
                    {n.icon ?? "📄"} {n.title || "Senza titolo"}
                  </span>
                  <span className="line-clamp-2 text-[11.5px] text-muted">{n.body || "—"}</span>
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
                      <span className="w-5 text-center">{n.icon ?? "📄"}</span>
                      <span className="truncate">{n.title || "Senza titolo"}</span>
                    </div>
                  ))}
                </>
              )}
              <div className="flex items-center px-2 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-wide text-faint">
                <span className="flex-1">{projectId ? "Pagine del progetto" : "Pagine"}</span>
              </div>
              {renderRoots(roots(projectId))}
              {roots(projectId).length === 0 && (
                <button type="button" onClick={() => create()} className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-[12.5px] text-muted hover:bg-hover">
                  <Plus size={13} /> Nuova pagina
                </button>
              )}
              {projectGroups.map((p) => (
                <div key={p.id}>
                  <div className="group flex items-center gap-1.5 px-2 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-wide text-faint">
                    <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
                    <span className="flex-1 truncate">{p.name}</span>
                    <button type="button" title={`Nuova pagina in ${p.name}`} onClick={() => create(undefined, p.id)} className="opacity-0 group-hover:opacity-100">
                      <Plus size={12} />
                    </button>
                  </div>
                  {renderRoots(roots(p.id))}
                </div>
              ))}
            </>
          )}
        </div>
      </div>
      <div className="min-w-0 flex-1 bg-panel">
        {current ? (
          <PageView key={current.id} note={current} onNavigate={(id) => onSelect(id)} onCreateChild={(p) => create(p)} />
        ) : (
          <EmptyState
            icon={<NotebookPen size={30} />}
            title="Seleziona una pagina o creane una nuova"
            text="Appunti di progetto, verbali di riunione, documentazione, immagini e screenshot. Premi «/» nell'editor per titoli, checklist, tabelle, toggle e immagini."
            action={
              <Button variant="primary" onClick={() => create()}>
                <Plus size={14} /> Nuova pagina
              </Button>
            }
          />
        )}
      </div>
    </div>
  );
}

export function NotesPage() {
  const routeId = useUi((s) => (s.route.page === "notes" ? s.route.id : undefined));
  const navigate = useUi((s) => s.navigate);
  const notes = useHub((s) => s.notes);
  const notepadId = useHub((s) => s.settings.notepadNoteId);
  const addNote = useHub((s) => s.addNote);
  // senza una pagina scelta si apre l'ultima modificata: gli appunti sono subito lì
  const fallback = useMemo(() => {
    const all = list(notes).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return all[0]?.id ?? (notepadId && notes[notepadId] ? notepadId : undefined);
  }, [notes, notepadId]);
  const selected = routeId ?? fallback;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-10 pb-4 pt-8">
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] font-bold tracking-tight">Appunti</h1>
          <div className="mt-0.5 text-[13.5px] text-muted">Tutti i tuoi appunti in un posto: pagine con titoli, checklist, tabelle e immagini incollate.</div>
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

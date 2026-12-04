import clsx from "clsx";
import { ArrowUpRight, ChevronRight, ChevronsDownUp, ChevronsUpDown, FilePlus2, Folder, FolderOpen, FolderPlus, ListChecks, Network, Pencil, Search, Trash2, Waypoints, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { allBranchKeys, explorerRows, rowKey, type ExplorerRow } from "../core/explorer";
import { canSetParent, ancestors as projectAncestors, withDescendants } from "../core/projectTree";
import { NoteGraph } from "./NoteGraph";
import { ancestors as noteAncestors, canMoveInto, descendants, isEmailNote, isFileNote, isFolder, isPdfNote, movePatches } from "../core/notesTree";
import { blankProject } from "../core/model";
import { isOpen } from "../core/selectors";
import type { Note } from "../core/types";
import { list, useHub } from "../store/hub";
import { useUi } from "../store/ui";
import { importNoteFiles, NoteIcon } from "../pages/Notes";
import { PRIORITY_COLORS } from "./ui";

const DRAG = "application/x-ph-explorer";
const STEP = 14;

function useStored<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? init : (JSON.parse(raw) as T);
    } catch {
      return init;
    }
  });
  const set = (n: T) => {
    setV(n);
    try {
      localStorage.setItem(key, JSON.stringify(n));
    } catch {
      /* preferenza solo locale */
    }
  };
  return [v, set];
}

interface Props {
  rootId: string;
  /** riga evidenziata (es. l'appunto aperto) */
  selectedKey?: string;
  onOpenNote: (id: string) => void;
  onClose: () => void;
}

/** Esplora risorse del progetto, ad albero come in Obsidian. */
export function ProjectExplorer({ rootId, selectedKey, onOpenNote, onClose }: Props) {
  const projects = useHub((s) => s.projects);
  const notesMap = useHub((s) => s.notes);
  const diagramsMap = useHub((s) => s.diagrams);
  const tasksMap = useHub((s) => s.tasks);
  const hub = useHub.getState;
  const navigate = useUi((s) => s.navigate);
  const openEditor = useUi((s) => s.openEditor);
  const confirm = useUi((s) => s.confirm);
  const setProjectDraft = useUi((s) => s.setProjectDraft);

  const [openKeys, setOpenKeys] = useStored<string[]>("ph-explorer-open", []);
  const expanded = useMemo(() => new Set(openKeys), [openKeys]);
  const [width, setWidth] = useStored<number>("ph-explorer-w", 280);
  const [query, setQuery] = useState("");
  const [showFilter, setShowFilter] = useState(false);
  const [focusKey, setFocusKey] = useState<string | undefined>();
  const [renaming, setRenaming] = useState<string | undefined>();
  const [dropKey, setDropKey] = useState<string | undefined>();
  const [graph, setGraph] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; row: ExplorerRow | null } | null>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const dragged = useRef<{ kind: ExplorerRow["kind"]; id: string } | null>(null);

  const notes = useMemo(() => list(notesMap), [notesMap]);
  const data = useMemo(() => ({ projects, notes, diagrams: list(diagramsMap), tasks: list(tasksMap), isOpen }), [projects, notes, diagramsMap, tasksMap]);
  const rows = useMemo(() => explorerRows(rootId, data, expanded, query), [rootId, data, expanded, query]);
  const root = projects[rootId];

  const setExpanded = (key: string, on: boolean) => {
    if (expanded.has(key) === on) return;
    const n = new Set(expanded);
    if (on) n.add(key);
    else n.delete(key);
    setOpenKeys([...n]);
  };

  // apre i rami che contengono l'elemento selezionato
  useEffect(() => {
    if (!selectedKey?.startsWith("n:")) return;
    const note = notesMap[selectedKey.slice(2)];
    if (!note) return;
    const need = [...noteAncestors(note, notesMap).map((a) => rowKey("note", a.id))];
    const pid = note.projectId;
    if (pid && pid !== rootId && projects[pid]) {
      for (const p of [...projectAncestors(projects[pid], projects), projects[pid]]) if (p.id !== rootId && projectAncestors(p, projects).some((a) => a.id === rootId)) need.push(rowKey("project", p.id));
    }
    const missing = need.filter((k) => !expanded.has(k));
    if (missing.length) setOpenKeys([...expanded, ...missing]);
    setFocusKey(selectedKey);
  }, [selectedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- azioni ----------
  const activate = (r: ExplorerRow, fromKeyboard = false) => {
    setFocusKey(r.key);
    switch (r.kind) {
      case "project":
      case "tasks":
        setExpanded(r.key, !r.expanded);
        break;
      case "note": {
        const n = notesMap[r.id];
        if (n && isFolder(n) && !fromKeyboard) setExpanded(r.key, !r.expanded);
        onOpenNote(r.id);
        break;
      }
      case "diagram":
        navigate({ page: "diagram", id: r.id });
        break;
      case "task":
        openEditor({ collection: "tasks", id: r.id });
        break;
    }
  };

  const create = async (where: ExplorerRow | null, kind: "note" | "folder") => {
    const parent = where?.kind === "note" ? notesMap[where.id] : undefined;
    const projectId = parent ? (parent.projectId ?? rootId) : where?.kind === "project" ? where.id : rootId;
    if (where) setExpanded(where.key, true);
    const n = await hub().addNote({ title: kind === "folder" ? "Nuova cartella" : "", kind, parentId: parent?.id, projectId, order: Date.now() });
    if (!n) return;
    if (kind === "folder") setRenaming(rowKey("note", n.id));
    onOpenNote(n.id);
  };

  const rename = async (r: ExplorerRow, value: string) => {
    setRenaming(undefined);
    const v = value.trim();
    if (!v || v === r.label) return;
    if (r.kind === "project") await hub().updateProject(r.id, { name: v });
    else if (r.kind === "note") await hub().updateNote(r.id, { title: v });
    else if (r.kind === "diagram") await hub().updateDiagram(r.id, { title: v });
    else if (r.kind === "task") await hub().updateTask(r.id, { title: v });
    treeRef.current?.focus();
  };

  const del = async (r: ExplorerRow) => {
    if (r.kind === "note") {
      const note = notesMap[r.id];
      if (!note) return;
      const sub = descendants(note.id, notes);
      const what = isFolder(note) ? "la cartella" : isPdfNote(note) ? "il PDF" : isEmailNote(note) ? "l'email" : "la pagina";
      if (!(await confirm({ title: `Eliminare ${what}?`, message: `«${r.label}» finirà nel cestino${sub.length ? ` insieme a ${sub.length} elementi contenuti` : ""}.`, confirmLabel: "Elimina", danger: true }))) return;
      for (const s of sub.reverse()) await hub().remove("notes", s.id);
      await hub().remove("notes", note.id, isFolder(note) ? "Cartella" : isPdfNote(note) ? "PDF" : isEmailNote(note) ? "Email" : "Pagina");
    } else if (r.kind === "diagram") {
      if (await confirm({ title: "Eliminare il diagramma?", message: `«${r.label}» finirà nel cestino.`, confirmLabel: "Elimina", danger: true })) await hub().remove("diagrams", r.id, "Diagramma");
    } else if (r.kind === "task") {
      await hub().deleteTask(r.id);
    }
    treeRef.current?.focus();
  };

  // ---------- trascinamento ----------
  type Dragged = { kind: ExplorerRow["kind"]; id: string };
  const canDrop = (d: Dragged, target: ExplorerRow | null): boolean => {
    const tKind = target?.kind ?? "project";
    const tId = target?.id ?? rootId;
    if (d.kind === "note") {
      if (tKind === "project") return true;
      if (tKind === "note") return canMoveInto(d.id, tId, notes);
      return false;
    }
    if (d.kind === "diagram") return tKind === "project" && diagramsMap[d.id]?.projectId !== tId;
    if (d.kind === "task") return (tKind === "project" || tKind === "tasks") && tasksMap[d.id]?.projectId !== tId;
    if (d.kind === "project") return tKind === "project" && tId !== d.id && projects[d.id]?.parentId !== tId && canSetParent(d.id, tId, projects);
    return false;
  };
  const drop = async (target: ExplorerRow | null) => {
    const d = dragged.current;
    dragged.current = null;
    setDropKey(undefined);
    if (!d || !canDrop(d, target)) return;
    const tKind = target?.kind ?? "project";
    const tId = target?.id ?? rootId;
    if (d.kind === "note") {
      const dest = tKind === "note" ? { parentId: tId } : { projectId: tId };
      for (const p of movePatches(d.id, dest, notes)) await hub().updateNote(p.id, p.patch);
    } else if (d.kind === "diagram") await hub().updateDiagram(d.id, { projectId: tId });
    else if (d.kind === "task") await hub().updateTask(d.id, { projectId: tId, milestoneId: undefined });
    else if (d.kind === "project") await hub().updateProject(d.id, { parentId: tId });
    if (target) setExpanded(target.key, true);
  };
  /** file da Esplora risorse di Windows: PDF ed email nella cartella o nel progetto */
  const fileTarget = (target: ExplorerRow | null) => !target || target.kind === "project" || (target.kind === "note" && !!notesMap[target.id] && !isFileNote(notesMap[target.id]));
  const dropFiles = async (target: ExplorerRow | null, files: File[]) => {
    setDropKey(undefined);
    const parent = target?.kind === "note" ? notesMap[target.id] : undefined;
    const last = await importNoteFiles(files, parent ? { parentId: parent.id, projectId: parent.projectId } : { projectId: target?.id ?? rootId });
    if (target) setExpanded(target.key, true);
    if (last) onOpenNote(last.id);
  };
  const dropProps = (target: ExplorerRow | null) => ({
    onDragOver: (e: DragEvent) => {
      if (!dragged.current && e.dataTransfer.types.includes("Files") && fileTarget(target)) {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "copy";
        setDropKey(target?.key ?? "root");
        return;
      }
      if (!dragged.current || !e.dataTransfer.types.includes(DRAG)) return;
      if (!canDrop(dragged.current, target)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      setDropKey(target?.key ?? "root");
    },
    onDragLeave: (e: DragEvent) => {
      if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropKey((k) => (k === (target?.key ?? "root") ? undefined : k));
    },
    onDrop: (e: DragEvent) => {
      if (!dragged.current && e.dataTransfer.files.length && fileTarget(target)) {
        e.preventDefault();
        e.stopPropagation();
        void dropFiles(target, Array.from(e.dataTransfer.files));
        return;
      }
      if (!dragged.current) return;
      e.preventDefault();
      e.stopPropagation();
      void drop(target);
    },
  });

  // ---------- tastiera ----------
  const onKey = (e: KeyboardEvent) => {
    if (renaming) return;
    const i = rows.findIndex((r) => r.key === focusKey);
    const cur = rows[i];
    const go = (r?: ExplorerRow) => {
      if (!r) return;
      e.preventDefault();
      setFocusKey(r.key);
      treeRef.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(r.key)}"]`)?.scrollIntoView({ block: "nearest" });
    };
    if (e.key === "ArrowDown") return go(rows[i < 0 ? 0 : Math.min(rows.length - 1, i + 1)]);
    if (e.key === "ArrowUp") return go(rows[i < 0 ? 0 : Math.max(0, i - 1)]);
    if (e.key === "Home") return go(rows[0]);
    if (e.key === "End") return go(rows[rows.length - 1]);
    if (!cur) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      if (cur.hasChildren && !cur.expanded) setExpanded(cur.key, true);
      else if (cur.expanded) go(rows[i + 1]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (cur.expanded) setExpanded(cur.key, false);
      else go(rows.find((r) => r.key === cur.parentKey));
    } else if (e.key === "Enter") {
      e.preventDefault();
      activate(cur, true);
    } else if (e.key === "F2" && cur.kind !== "tasks") {
      e.preventDefault();
      setRenaming(cur.key);
    } else if ((e.key === "Delete" || e.key === "Backspace") && (cur.kind === "note" || cur.kind === "diagram" || cur.kind === "task")) {
      e.preventDefault();
      void del(cur);
    }
  };

  const collapseAll = openKeys.length > 0;
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = width;
    let w = w0;
    const move = (ev: PointerEvent) => {
      w = Math.max(200, Math.min(520, w0 + ev.clientX - x0));
      (treeRef.current?.parentElement as HTMLElement | null)?.style.setProperty("width", `${w}px`);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setWidth(w);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  if (!root) return null;
  return (
    <aside className="relative flex h-full shrink-0 flex-col border-r border-line bg-panel-2/60" style={{ width }} aria-label="Esplora progetto">
      <div className="flex h-10 shrink-0 items-center gap-0.5 border-b border-line px-2">
        <span className="ml-1 mr-auto truncate text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Esplora</span>
        <HeadBtn title="Nuova pagina" onClick={() => create(null, "note")}>
          <FilePlus2 size={15} />
        </HeadBtn>
        <HeadBtn title="Nuova cartella" onClick={() => create(null, "folder")}>
          <FolderPlus size={15} />
        </HeadBtn>
        <HeadBtn title={collapseAll ? "Comprimi tutto" : "Espandi tutto"} onClick={() => setOpenKeys(collapseAll ? [] : allBranchKeys(rootId, data))}>
          {collapseAll ? <ChevronsDownUp size={15} /> : <ChevronsUpDown size={15} />}
        </HeadBtn>
        <HeadBtn title="Grafo dei collegamenti" onClick={() => setGraph(true)}>
          <Waypoints size={15} />
        </HeadBtn>
        <HeadBtn title="Filtra" active={showFilter} onClick={() => (setShowFilter(!showFilter), setQuery(""))}>
          <Search size={15} />
        </HeadBtn>
        <HeadBtn title="Chiudi l'albero (Ctrl+Shift+E)" onClick={onClose}>
          <X size={15} />
        </HeadBtn>
      </div>
      {showFilter && (
        <div className="shrink-0 border-b border-line px-2 py-1.5">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") (setShowFilter(false), setQuery(""), treeRef.current?.focus());
              if (e.key === "ArrowDown") (e.preventDefault(), setFocusKey(rows[0]?.key), treeRef.current?.focus());
            }}
            placeholder="Filtra per nome…"
            aria-label="Filtra l'albero"
            className="h-7 w-full rounded-md border border-line bg-panel px-2 text-[12.5px] outline-none focus:border-accent"
          />
        </div>
      )}
      <div
        ref={treeRef}
        role="tree"
        aria-label={`Contenuto di ${root.name}`}
        tabIndex={0}
        onKeyDown={onKey}
        onFocus={() => !focusKey && rows[0] && setFocusKey(rows[0].key)}
        onContextMenu={(e) => {
          if (e.target === e.currentTarget) (e.preventDefault(), setMenu({ x: e.clientX, y: e.clientY, row: null }));
        }}
        className={clsx("min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-1.5 outline-none", dropKey === "root" && "bg-accent-soft/60")}
        {...dropProps(null)}
      >
        {rows.map((r) => (
          <Row
            key={r.key}
            row={r}
            selected={r.key === selectedKey}
            focused={r.key === focusKey}
            dropping={r.key === dropKey}
            renaming={r.key === renaming}
            note={r.kind === "note" ? notesMap[r.id] : undefined}
            color={r.kind === "project" ? projects[r.id]?.color : undefined}
            priority={r.kind === "task" ? tasksMap[r.id]?.priority : undefined}
            onActivate={() => activate(r)}
            onToggle={() => setExpanded(r.key, !r.expanded)}
            onRename={(v) => rename(r, v)}
            onCancelRename={() => (setRenaming(undefined), treeRef.current?.focus())}
            onOpenProject={() => navigate({ page: "project", id: r.id })}
            onComplete={() => hub().completeTask(r.id)}
            onMenu={(x, y) => (setFocusKey(r.key), setMenu({ x, y, row: r }))}
            dragProps={
              r.kind === "tasks"
                ? undefined
                : {
                    draggable: !renaming,
                    onDragStart: (e: DragEvent) => {
                      dragged.current = { kind: r.kind, id: r.id };
                      e.dataTransfer.setData(DRAG, r.key);
                      e.dataTransfer.effectAllowed = "move";
                    },
                    onDragEnd: () => ((dragged.current = null), setDropKey(undefined)),
                  }
            }
            dropProps={r.kind === "project" || r.kind === "tasks" || (r.kind === "note" && notesMap[r.id] && !isFileNote(notesMap[r.id])) ? dropProps(r) : undefined}
          />
        ))}
        {rows.length === 0 && <div className="px-4 py-6 text-center text-[12.5px] text-muted">{query ? "Nessun risultato." : "Il progetto è vuoto: crea una pagina o una cartella con i pulsanti in alto o con il tasto destro, oppure trascina qui PDF ed email."}</div>}
      </div>
      <div role="separator" aria-orientation="vertical" aria-label="Ridimensiona l'albero" onPointerDown={startResize} className="absolute -right-1 top-0 z-10 h-full w-2 cursor-col-resize hover:bg-accent/30" />
      {graph && (
        <NoteGraph
          notes={notes.filter((n) => n.projectId && withDescendants(rootId, projects).includes(n.projectId))}
          focusId={selectedKey?.startsWith("n:") ? selectedKey.slice(2) : undefined}
          title={root.name}
          onOpen={(id) => (setGraph(false), onOpenNote(id))}
          onClose={() => setGraph(false)}
        />
      )}
      {menu &&
        createPortal(
          <ExplorerMenu
            x={menu.x}
            y={menu.y}
            onClose={() => setMenu(null)}
            items={[
              ...(!menu.row || menu.row.kind === "project" || (menu.row.kind === "note" && !isFileNote(notesMap[menu.row.id] ?? ({ kind: "note" } as Note)))
                ? [
                    { label: "Nuova pagina", icon: <FilePlus2 size={14} />, run: () => create(menu.row, "note") },
                    { label: "Nuova cartella", icon: <FolderPlus size={14} />, run: () => create(menu.row, "folder") },
                  ]
                : []),
              ...(!menu.row || menu.row.kind === "project" ? [{ label: "Nuovo sottoprogetto", icon: <Folder size={14} />, run: () => setProjectDraft({ ...blankProjectFor(menu.row?.id ?? rootId, projects[menu.row?.id ?? rootId]?.color) }) }] : []),
              ...(menu.row?.kind === "project" ? [{ label: "Apri il progetto", icon: <ArrowUpRight size={14} />, run: () => navigate({ page: "project", id: menu.row!.id }) }] : []),
              ...(menu.row && menu.row.kind !== "tasks" ? [{ label: "Rinomina", hint: "F2", icon: <Pencil size={14} />, run: () => setRenaming(menu.row!.key) }] : []),
              ...(menu.row && (menu.row.kind === "note" || menu.row.kind === "diagram" || menu.row.kind === "task") ? [{ label: "Elimina", hint: "Canc", icon: <Trash2 size={14} />, danger: true, run: () => del(menu.row!) }] : []),
            ]}
          />,
          document.body,
        )}
    </aside>
  );
}

const blankProjectFor = (parentId: string, color?: string) => ({ ...blankProject(), parentId, ...(color ? { color } : {}) });

function HeadBtn({ title, onClick, active, children }: { title: string; onClick: () => void; active?: boolean; children: ReactNode }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick} className={clsx("flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-text", active && "bg-hover text-text")}>
      {children}
    </button>
  );
}

interface RowProps {
  row: ExplorerRow;
  selected: boolean;
  focused: boolean;
  dropping: boolean;
  renaming: boolean;
  note?: Note;
  color?: string;
  priority?: number;
  onActivate: () => void;
  onToggle: () => void;
  onRename: (v: string) => void;
  onCancelRename: () => void;
  onOpenProject: () => void;
  onComplete: () => void;
  onMenu: (x: number, y: number) => void;
  dragProps?: Record<string, unknown>;
  dropProps?: Record<string, unknown>;
}

function Row({ row, selected, focused, dropping, renaming, note, color, priority, onActivate, onToggle, onRename, onCancelRename, onOpenProject, onComplete, onMenu, dragProps, dropProps }: RowProps) {
  const icon =
    row.kind === "project" ? (
      row.expanded ? (
        <FolderOpen size={14} style={{ color }} />
      ) : (
        <Folder size={14} style={{ color }} fill={color} fillOpacity={0.18} />
      )
    ) : row.kind === "note" && note ? (
      <NoteIcon note={note} size={14} open={row.expanded} />
    ) : row.kind === "diagram" ? (
      <Network size={14} className="text-violet-500" />
    ) : row.kind === "tasks" ? (
      <ListChecks size={14} className="text-emerald-600" />
    ) : (
      <button
        type="button"
        aria-label="Completa"
        title="Completa"
        onClick={(e) => (e.stopPropagation(), onComplete())}
        className="h-3 w-3 rounded-full border-[1.5px] hover:bg-current/20"
        style={{ borderColor: PRIORITY_COLORS[priority ?? 0] === "var(--faint)" ? "var(--muted)" : PRIORITY_COLORS[priority ?? 0] }}
      />
    );
  return (
    <div
      role="treeitem"
      aria-level={row.depth + 1}
      aria-expanded={row.hasChildren ? row.expanded : undefined}
      aria-selected={selected}
      aria-label={row.label}
      data-key={row.key}
      data-kind={row.kind}
      onClick={onActivate}
      onDoubleClick={row.kind === "project" ? onOpenProject : undefined}
      onContextMenu={(e) => (e.preventDefault(), e.stopPropagation(), onMenu(e.clientX, e.clientY))}
      {...dragProps}
      {...dropProps}
      className={clsx(
        "group relative mx-1.5 flex h-[26px] cursor-pointer select-none items-center gap-1.5 rounded-md pr-1.5 text-[13px]",
        selected ? "bg-accent-soft font-medium text-text" : "text-text/85 hover:bg-hover",
        focused && "ring-1 ring-inset ring-accent/60",
        dropping && "bg-accent-soft ring-2 ring-inset ring-accent",
        row.kind === "project" && "font-medium",
      )}
      style={{ paddingLeft: 4 + row.depth * STEP }}
    >
      {/* linee di rientro */}
      {Array.from({ length: row.depth }, (_, i) => (
        <span key={i} aria-hidden className="pointer-events-none absolute top-0 h-full border-l border-line" style={{ left: 11 + i * STEP }} />
      ))}
      <span
        aria-hidden
        onClick={(e) => {
          if (!row.hasChildren) return;
          e.stopPropagation();
          onToggle();
        }}
        className={clsx("flex h-4 w-4 shrink-0 items-center justify-center text-faint", row.hasChildren && "hover:text-text")}
      >
        {row.hasChildren && <ChevronRight size={12} className={clsx("transition-transform", row.expanded && "rotate-90")} />}
      </span>
      <span className="flex w-4 shrink-0 items-center justify-center text-[13px] leading-none">{icon}</span>
      {renaming ? (
        <input
          autoFocus
          defaultValue={row.label}
          aria-label="Nuovo nome"
          onClick={(e) => e.stopPropagation()}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") onRename(e.currentTarget.value);
            if (e.key === "Escape") onCancelRename();
          }}
          onBlur={(e) => onRename(e.currentTarget.value)}
          className="h-[22px] min-w-0 flex-1 rounded border border-accent bg-panel px-1 text-[13px] outline-none"
        />
      ) : (
        <span className={clsx("min-w-0 flex-1 truncate", row.kind === "task" && "text-[12.5px]")}>{row.label}</span>
      )}
      {row.count !== undefined && <span className="text-[11px] tabular text-faint">{row.count}</span>}
      {row.kind === "project" && !renaming && (
        <button type="button" title="Apri il progetto" aria-label={`Apri ${row.label}`} onClick={(e) => (e.stopPropagation(), onOpenProject())} className="hidden h-5 w-5 items-center justify-center rounded text-faint hover:bg-panel hover:text-text group-hover:flex">
          <ArrowUpRight size={13} />
        </button>
      )}
    </div>
  );
}

function ExplorerMenu({ x, y, items, onClose }: { x: number; y: number; items: { label: string; icon: ReactNode; hint?: string; danger?: boolean; run: () => void }[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  useEffect(() => {
    const el = ref.current;
    if (el) {
      const r = el.getBoundingClientRect();
      setPos({ x: Math.min(x, window.innerWidth - r.width - 8), y: Math.min(y, window.innerHeight - r.height - 8) });
      el.querySelector<HTMLElement>("button")?.focus();
    }
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", close, true);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", close, true);
      window.removeEventListener("blur", onClose);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={ref} role="menu" aria-label="Azioni dell'albero" className="glass fixed z-[200] min-w-[200px] rounded-xl border border-line p-1 shadow-xl" style={{ left: pos.x, top: pos.y }}>
      {items.map((it) => (
        <button
          key={it.label}
          type="button"
          role="menuitem"
          onClick={() => (onClose(), it.run())}
          className={clsx("flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] hover:bg-hover focus:bg-hover focus:outline-none", it.danger && "text-danger")}
        >
          <span className="text-muted">{it.icon}</span>
          <span className="flex-1">{it.label}</span>
          {it.hint && <span className="text-[11px] text-faint">{it.hint}</span>}
        </button>
      ))}
    </div>
  );
}

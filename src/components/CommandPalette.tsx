import clsx from "clsx";
import { Network, Shapes, CalendarPlus, CheckSquare, FileText, FolderKanban, FolderPlus, Inbox, NotebookPen, PanelRightOpen, Search, Sparkles, SquarePlus, Archive, CalendarDays, StickyNote } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { todayISO } from "../core/dates";
import { blankEvent, blankProject } from "../core/model";
import { searchAll, norm, type SearchResult } from "../core/search";
import { asHubError, backend } from "../lib/backend";
import { list, useHub } from "../store/hub";
import { toast, useUi, type Page } from "../store/ui";

interface Command {
  id: string;
  label: string;
  icon: ReactNode;
  hint?: string;
  run: () => void;
}

const KIND_ICON: Record<SearchResult["kind"], ReactNode> = {
  task: <CheckSquare size={15} />,
  project: <FolderKanban size={15} />,
  note: <FileText size={15} />,
  event: <CalendarDays size={15} />,
  inbox: <Inbox size={15} />,
  diagram: <Network size={15} />,
};

export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen);
  const setPalette = useUi((s) => s.setPalette);
  const navigate = useUi((s) => s.navigate);
  const openEditor = useUi((s) => s.openEditor);
  const data = useHub();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  useEffect(() => {
    if (open) {
      setQ("");
      setSel(0);
    }
  }, [open]);

  const commands: Command[] = useMemo(() => {
    const go = (page: Page, label: string, icon: ReactNode): Command => ({ id: "go-" + page, label: `Vai a: ${label}`, icon, run: () => navigate({ page }) });
    return [
      {
        id: "new-task",
        label: "Nuova attività",
        icon: <SquarePlus size={15} />,
        hint: "Ctrl N",
        run: async () => {
          const t = await useHub.getState().addTask({ title: "Nuova attività" });
          if (t) openEditor({ collection: "tasks", id: t.id });
        },
      },
      { id: "new-event", label: "Nuovo evento", icon: <CalendarPlus size={15} />, run: () => useUi.getState().setEventDraft(blankEvent({ start: `${todayISO()}T09:00`, end: `${todayISO()}T10:00` })) },
      { id: "new-project", label: "Nuovo progetto", icon: <FolderPlus size={15} />, run: () => useUi.getState().setProjectDraft(blankProject()) },
      {
        id: "new-note",
        label: "Nuova nota",
        icon: <NotebookPen size={15} />,
        run: async () => {
          const n = await useHub.getState().addNote({ title: "" });
          if (n) navigate({ page: "notes", id: n.id });
        },
      },
      {
        id: "new-diagram",
        label: "Nuovo diagramma",
        icon: <Shapes size={15} />,
        run: async () => {
          const d = await useHub.getState().addDiagram({ title: "Nuovo diagramma", engine: "hub", scene: { type: "personalhub-diagram", version: 1, nodes: [], edges: [] } });
          if (d) navigate({ page: "diagram", id: d.id });
        },
      },
      { id: "briefing", label: "Mostra il Morning Briefing", icon: <Sparkles size={15} />, run: () => useUi.getState().setBriefing(true) },
      ...(backend().isDesktop
        ? [
            { id: "widget", label: "Apri il widget", icon: <PanelRightOpen size={15} />, run: () => backend().windowShow("widget") },
            { id: "notepad", label: "Apri il blocco appunti", icon: <StickyNote size={15} />, run: () => backend().windowShow("notepad") },
            {
              id: "backup",
              label: "Crea un backup adesso",
              icon: <Archive size={15} />,
              run: async () => {
                try {
                  const name = await backend().backupNow("manuale");
                  toast("success", `Backup creato: ${name}`);
                } catch (e) {
                  toast("error", asHubError(e).message);
                }
              },
            },
          ]
        : []),
      go("today", "Oggi", <Search size={15} />),
      go("inbox", "Inbox", <Inbox size={15} />),
      go("upcoming", "Prossimi 7 giorni", <Search size={15} />),
      go("calendar", "Calendario", <CalendarDays size={15} />),
      go("tasks", "Tutte le attività", <CheckSquare size={15} />),
      go("waiting", "In attesa", <Search size={15} />),
      go("projects", "Progetti", <FolderKanban size={15} />),
      go("notes", "Note", <NotebookPen size={15} />),
      go("diagrams", "Diagrammi", <Network size={15} />),
      go("review", "Revisione settimanale", <Search size={15} />),
      go("stats", "Statistiche", <Search size={15} />),
      go("trash", "Cestino", <Search size={15} />),
      go("settings", "Impostazioni", <Search size={15} />),
    ];
  }, [navigate, openEditor]);

  const results = useMemo(() => {
    const term = norm(q.trim());
    const cmds = term ? commands.filter((c) => norm(c.label).includes(term)) : commands.slice(0, 6);
    const found = q.trim()
      ? searchAll(q, { tasks: list(data.tasks), projects: list(data.projects), notes: list(data.notes), events: list(data.events), inbox: list(data.inbox), diagrams: list(data.diagrams) }, 30)
      : [];
    return [...found.map((r) => ({ type: "result" as const, r })), ...cmds.map((c) => ({ type: "command" as const, c }))];
  }, [q, commands, data.tasks, data.projects, data.notes, data.events, data.inbox, data.diagrams]);

  const run = (i: number) => {
    const item = results[i];
    if (!item) return;
    setPalette(false);
    if (item.type === "command") return item.c.run();
    const r = item.r;
    if (r.kind === "task") openEditor({ collection: "tasks", id: r.id });
    else if (r.kind === "project") navigate({ page: "project", id: r.id });
    else if (r.kind === "note") navigate({ page: "notes", id: r.id });
    else if (r.kind === "inbox") navigate({ page: "inbox" });
    else if (r.kind === "diagram") navigate({ page: "diagram", id: r.id });
    else if (r.kind === "event") useUi.getState().openEditor({ collection: "events", id: r.id });
  };

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-[12vh]" onMouseDown={() => setPalette(false)}>
      <div className="anim-fade w-[620px] overflow-hidden rounded-xl border border-line bg-panel shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search size={16} className="text-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => Math.min(results.length - 1, s + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(0, s - 1));
              } else if (e.key === "Enter") run(sel);
              else if (e.key === "Escape") setPalette(false);
            }}
            placeholder="Cerca attività, progetti, note, eventi… o un comando"
            className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
          />
        </div>
        <div className="max-h-[52vh] overflow-y-auto p-1.5">
          {results.length === 0 && <div className="px-3 py-6 text-center text-[13px] text-muted">Nessun risultato per «{q}»</div>}
          {results.map((item, i) => (
            <button
              key={item.type === "result" ? item.r.kind + item.r.id : item.c.id}
              type="button"
              onMouseMove={() => setSel(i)}
              onClick={() => run(i)}
              className={clsx("flex w-full items-center gap-3 rounded-md px-3 py-2 text-left", sel === i && "bg-hover")}
            >
              <span className="text-muted">{item.type === "result" ? KIND_ICON[item.r.kind] : item.c.icon}</span>
              <span className={clsx("flex-1 truncate text-[13.5px]", item.type === "result" && item.r.done && "text-faint line-through")}>{item.type === "result" ? item.r.title : item.c.label}</span>
              <span className="text-[11.5px] text-faint">{item.type === "result" ? item.r.subtitle : item.c.hint ?? "Comando"}</span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

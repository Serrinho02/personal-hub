import clsx from "clsx";
import { Archive, Binary, CheckCircle2, EthernetPort, PanelLeft, ChevronRight, FolderKanban, FolderTree, ListChecks, MoreHorizontal, Network, NotebookPen, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNow } from "../components/hooks";
import { ProjectExplorer } from "../components/ProjectExplorer";
import { DeviceInventory } from "../components/DeviceInventory";
import { IpamView } from "../components/IpamView";
import { QuickAdd } from "../components/QuickAdd";
import { PageHeader } from "../components/Shell";
import { TaskRow } from "../components/TaskRow";
import { Button, EmptyState, IconButton, Menu, MenuItem } from "../components/ui";
import { textToDoc } from "../core/markdown";
import { blankProject } from "../core/model";
import { ancestors, withDescendants } from "../core/projectTree";
import { isOpen, isOverdue } from "../core/selectors";
import { list, useHub, useTasks } from "../store/hub";
import { useUi } from "../store/ui";
import { DiagramsGallery } from "./Diagrams";
import { NotesWorkspace } from "./Notes";
import { groupTasks } from "./Tasks";

export function ProjectsPage() {
  const projects = useHub((s) => s.projects);
  const tasks = useTasks();
  const notes = useHub((s) => s.notes);
  const diagrams = useHub((s) => s.diagrams);
  const navigate = useUi((s) => s.navigate);
  const setProjectDraft = useUi((s) => s.setProjectDraft);
  const [showClosed, setShowClosed] = useState(false);
  const visibleP = (p: { status: string }) => showClosed || (p.status !== "done" && p.status !== "archived");
  const items = list(projects)
    .filter((p) => visibleP(p) && !(p.parentId && projects[p.parentId]))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="h-full overflow-y-auto">
      <PageHeader
        title="Progetti"
        subtitle="Ogni progetto raccoglie le sue attività, i suoi appunti e i suoi diagrammi."
        actions={
          <>
            <Button variant="ghost" onClick={() => setShowClosed(!showClosed)}>
              <Archive size={14} /> {showClosed ? "Nascondi archiviati" : "Mostra archiviati"}
            </Button>
            <Button variant="primary" onClick={() => setProjectDraft(blankProject())}>
              <Plus size={15} /> Nuovo progetto
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 px-10 pb-12 lg:grid-cols-2 2xl:grid-cols-3">
        {items.length === 0 && (
          <div className="card col-span-full">
            <EmptyState icon={<FolderKanban size={24} />} title="Nessun progetto" text="Crea un progetto per tenere insieme attività, appunti e diagrammi di un cliente o di un lavoro." action={<Button variant="primary" onClick={() => setProjectDraft(blankProject())}>Crea il primo progetto</Button>} />
          </div>
        )}
        {items.map((p) => {
          const ids = withDescendants(p.id, projects);
          const subs = list(projects)
            .filter((c) => c.parentId === p.id && visibleP(c))
            .sort((a, b) => a.name.localeCompare(b.name));
          const own = tasks.filter((t) => t.projectId && ids.includes(t.projectId) && !t.parentId);
          const open = own.filter(isOpen);
          const late = open.filter((t) => isOverdue(t)).length;
          const n = Object.values(notes).filter((x) => x.projectId && ids.includes(x.projectId)).length;
          const d = Object.values(diagrams).filter((x) => x.projectId && ids.includes(x.projectId)).length;
          return (
            <button key={p.id} type="button" onClick={() => navigate({ page: "project", id: p.id })} className="card group flex flex-col gap-4 p-5 text-left transition-transform hover:-translate-y-0.5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl text-[16px] font-bold text-white" style={{ background: `linear-gradient(135deg, ${p.color}, color-mix(in srgb, ${p.color} 60%, #000))` }}>
                  {p.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15.5px] font-semibold">{p.name}</div>
                  {p.description && <div className="truncate text-[12.5px] text-muted">{p.description}</div>}
                </div>
                {(p.status === "done" || p.status === "archived") && <span className="rounded-full bg-panel-2 px-2 py-0.5 text-[11px] text-muted">{p.status === "done" ? "Completato" : "Archiviato"}</span>}
              </div>
              {subs.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {subs.map((c) => (
                    <span
                      key={c.id}
                      role="link"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate({ page: "project", id: c.id });
                      }}
                      className="flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-[12px] text-muted hover:bg-hover hover:text-text"
                    >
                      <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                      {c.name}
                    </span>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-4 text-[12.5px] text-muted">
                <span className="flex items-center gap-1.5">
                  <ListChecks size={14} /> {open.length} aperte
                </span>
                {late > 0 && <span className="font-medium text-danger">{late} in ritardo</span>}
                <span className="flex items-center gap-1.5">
                  <NotebookPen size={14} /> {n}
                </span>
                <span className="flex items-center gap-1.5">
                  <Network size={14} /> {d}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Tab = "tasks" | "notes" | "diagrams" | "devices" | "ipam";

export function ProjectPage({ id }: { id: string }) {
  const project = useHub((s) => s.projects[id]);
  const projects = useHub((s) => s.projects);
  const [withSubs, setWithSubs] = useState(true);
  const allTasks = useTasks();
  const updateProject = useHub((s) => s.updateProject);
  const remove = useHub((s) => s.remove);
  const addNote = useHub((s) => s.addNote);
  const navigate = useUi((s) => s.navigate);
  const setProjectDraft = useUi((s) => s.setProjectDraft);
  const confirm = useUi((s) => s.confirm);
  const now = useNow(30_000);
  const [tab, setTab] = useState<Tab>("tasks");
  const [showDone, setShowDone] = useState(false);
  const [notePage, setNotePage] = useState<string | undefined>();
  useEffect(() => setTab("tasks"), [id]);
  const [treeOpen, setTreeOpenState] = useState(() => {
    try {
      return localStorage.getItem("ph-explorer") !== "0";
    } catch {
      return true;
    }
  });
  const setTreeOpen = (v: boolean) => {
    setTreeOpenState(v);
    try {
      localStorage.setItem("ph-explorer", v ? "1" : "0");
    } catch {
      /* solo locale */
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      // nel testo Ctrl+Maiusc+E centra il paragrafo
      if (t && (t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setTreeOpenState((v) => {
          try {
            localStorage.setItem("ph-explorer", v ? "0" : "1");
          } catch {
            /* solo locale */
          }
          return !v;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // La documentazione testuale delle versioni precedenti diventa una pagina del progetto
  useEffect(() => {
    if (tab !== "notes" || !project || !project.notes.trim()) return;
    (async () => {
      const n = await addNote({ title: "Documentazione", icon: "📚", projectId: id, doc: textToDoc(project.notes), body: project.notes, pinned: false });
      if (n) {
        await updateProject(id, { notes: "" });
        setNotePage(n.id);
      }
    })();
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const subIds = useMemo(() => withDescendants(id, projects), [id, projects]);
  const hasSubs = subIds.length > 1;
  const devicesMap = useHub((s) => s.devices);
  const deviceCount = useMemo(() => list(devicesMap).filter((d) => d.projectId && subIds.includes(d.projectId) && d.status !== "retired").length, [devicesMap, subIds]);
  const tasks = useMemo(() => allTasks.filter((t) => t.projectId && (withSubs ? subIds.includes(t.projectId) : t.projectId === id) && !t.parentId), [allTasks, id, subIds, withSubs]);
  const open = tasks.filter(isOpen);
  const groups = useMemo(() => groupTasks(open, now), [open, now]);
  const done = tasks.filter((t) => !isOpen(t)).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  if (!project) return <EmptyState title="Progetto non trovato" action={<Button onClick={() => navigate({ page: "projects" })}>Torna ai progetti</Button>} />;
  const children = list(projects)
    .filter((c) => c.parentId === id && c.status !== "archived")
    .sort((a, b) => a.name.localeCompare(b.name));
  const crumbs = ancestors(project, projects);
  const pct = tasks.length ? Math.round((done.length / tasks.length) * 100) : 0;

  const TabBtn = ({ t, icon, label, count }: { t: Tab; icon: React.ReactNode; label: string; count?: number }) => (
    <button type="button" onClick={() => setTab(t)} className={clsx("flex h-9 items-center gap-2 rounded-xl px-4 text-[13px] font-medium transition-all", tab === t ? "bg-panel text-text shadow-[0_1px_2px_rgba(0,0,0,.06),0_4px_12px_-6px_rgba(0,0,0,.2)]" : "text-muted hover:text-text")}>
      {icon}
      {label}
      {!!count && <span className="text-[11.5px] text-faint tabular">{count}</span>}
    </button>
  );

  return (
    <div className="flex h-full">
      {treeOpen && (
        <ProjectExplorer
          rootId={id}
          selectedKey={tab === "notes" && notePage ? `n:${notePage}` : undefined}
          onOpenNote={(nid) => (setTab("notes"), setNotePage(nid))}
          onClose={() => setTreeOpen(false)}
        />
      )}
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <div className="shrink-0 px-10 pt-8">
        {crumbs.length > 0 && (
          <div className="mb-2 flex items-center gap-1 text-[12.5px] text-muted" aria-label="Percorso del progetto">
            {crumbs.map((c) => (
              <span key={c.id} className="flex items-center gap-1">
                <button type="button" onClick={() => navigate({ page: "project", id: c.id })} className="flex items-center gap-1.5 rounded px-1 hover:bg-hover hover:text-text">
                  <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                  {c.name}
                </button>
                <ChevronRight size={12} className="text-faint" />
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-4">
          {!treeOpen && (
            <IconButton title="Mostra l'albero del progetto (Ctrl+Shift+E)" onClick={() => setTreeOpen(true)} className="h-9 w-9">
              <PanelLeft size={16} />
            </IconButton>
          )}
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl text-[20px] font-bold text-white shadow-[0_8px_20px_-8px_var(--c)]" style={{ background: `linear-gradient(135deg, ${project.color}, color-mix(in srgb, ${project.color} 60%, #000))`, ["--c" as string]: project.color }}>
            {project.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[28px] font-bold tracking-tight">{project.name}</h1>
            <div className="mt-0.5 flex items-center gap-3 text-[13px] text-muted">
              {project.description && <span className="truncate">{project.description}</span>}
              {tasks.length > 0 && (
                <span className="flex items-center gap-2">
                  <span className="h-1.5 w-24 overflow-hidden rounded-full bg-line">
                    <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: project.color }} />
                  </span>
                  {done.length}/{tasks.length}
                </span>
              )}
            </div>
          </div>
          <Button onClick={() => setProjectDraft({ ...blankProject(), parentId: id, color: project.color })} title="Crea un sottoprogetto di questo progetto">
            <FolderTree size={14} /> Sottoprogetto
          </Button>
          <Button onClick={() => setProjectDraft(project)}>
            <Pencil size={14} /> Modifica
          </Button>
          <Menu
            align="right"
            trigger={(o) => (
              <IconButton title="Altre azioni" onClick={o} className="h-9 w-9">
                <MoreHorizontal size={16} />
              </IconButton>
            )}
          >
            {(close) => (
              <>
                {project.status !== "done" && (
                  <MenuItem onClick={() => (close(), updateProject(id, { status: "done" }))} icon={<CheckCircle2 size={14} />}>
                    Segna come completato
                  </MenuItem>
                )}
                <MenuItem onClick={() => (close(), updateProject(id, { status: project.status === "archived" ? "active" : "archived" }))} icon={<Archive size={14} />}>
                  {project.status === "archived" ? "Ripristina dall'archivio" : "Archivia"}
                </MenuItem>
                <MenuItem
                  danger
                  icon={<Trash2 size={14} />}
                  onClick={async () => {
                    close();
                    const ok = await confirm({
                      title: "Eliminare il progetto?",
                      message: `«${project.name}» finirà nel cestino. Attività, appunti e diagrammi restano, senza progetto.${children.length ? " I sottoprogetti salgono di un livello." : ""}`,
                      confirmLabel: "Elimina",
                      danger: true,
                    });
                    if (!ok) return;
                    for (const c of list(projects).filter((c) => c.parentId === id)) await updateProject(c.id, { parentId: project.parentId });
                    for (const t of allTasks.filter((t) => t.projectId === id)) await useHub.getState().updateTask(t.id, { projectId: undefined, milestoneId: undefined });
                    await remove("projects", id, "Progetto");
                    navigate({ page: "projects" });
                  }}
                >
                  Elimina
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
        {children.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Sottoprogetti</span>
            {children.map((c) => {
              const n = allTasks.filter((t) => t.projectId && withDescendants(c.id, projects).includes(t.projectId) && isOpen(t) && !t.parentId).length;
              return (
                <button key={c.id} type="button" onClick={() => navigate({ page: "project", id: c.id })} className="glass flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[12.5px] hover:border-accent">
                  <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                  {c.name}
                  {n > 0 && <span className="text-[11px] text-faint tabular">{n}</span>}
                </button>
              );
            })}
          </div>
        )}
        <div className="mt-6 inline-flex gap-1 rounded-2xl bg-panel-2 p-1">
          <TabBtn t="tasks" icon={<ListChecks size={15} />} label="Attività" count={open.length} />
          <TabBtn t="notes" icon={<NotebookPen size={15} />} label="Appunti" />
          <TabBtn t="diagrams" icon={<Network size={15} />} label="Diagrammi" />
          <TabBtn t="devices" icon={<EthernetPort size={15} />} label="Dispositivi" count={deviceCount} />
          <TabBtn t="ipam" icon={<Binary size={15} />} label="IPAM" />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-10 pb-12 pt-5">
        {tab === "tasks" && (
          <div className="max-w-[880px]">
            <QuickAdd autoFocus big defaults={{ projectId: id }} placeholder={`Nuova attività in ${project.name}…`} />
            {hasSubs && (
              <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 px-1 text-[12.5px] text-muted">
                <input type="checkbox" checked={withSubs} onChange={(e) => setWithSubs(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--accent)]" />
                Includi le attività dei sottoprogetti
              </label>
            )}
            <div className="mt-6 flex flex-col gap-6">
              {groups.map((g) => (
                <section key={g.key}>
                  <div className={clsx("mb-1.5 px-3 text-[12px] font-bold uppercase tracking-[0.08em]", g.tone === "danger" ? "text-danger" : g.tone === "accent" ? "text-accent" : "text-muted")}>
                    {g.title} <span className="font-medium text-faint">{g.tasks.length}</span>
                  </div>
                  <div className="card p-1.5">
                    {g.tasks.map((t) => (
                      <TaskRow key={t.id} task={t} now={now} showProject={t.projectId !== id} />
                    ))}
                  </div>
                </section>
              ))}
              {groups.length === 0 && <div className="card px-6 py-10 text-center text-[13px] text-muted">Nessuna attività aperta in questo progetto.</div>}
              {done.length > 0 && (
                <div>
                  <button type="button" onClick={() => setShowDone(!showDone)} className="px-3 text-[12.5px] font-medium text-muted hover:text-text">
                    {showDone ? "Nascondi" : "Mostra"} completate ({done.length})
                  </button>
                  {showDone && (
                    <div className="card mt-2 p-1.5 opacity-80">
                      {done.map((t) => (
                        <TaskRow key={t.id} task={t} now={now} showProject={t.projectId !== id} />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
        {tab === "diagrams" && <DiagramsGallery projectId={id} />}
        {tab === "devices" && <DeviceInventory projectId={id} />}
        {tab === "ipam" && <IpamView projectId={id} />}
        {tab === "notes" && (
          <div className="card h-[calc(100vh-230px)] min-h-[420px] overflow-hidden">
            <NotesWorkspace projectId={id} selectedId={notePage} onSelect={setNotePage} hideTree={treeOpen} />
          </div>
        )}
      </div>
    </div>
    </div>
  );
}

import clsx from "clsx";
import { Archive, CalendarDays, Diamond, FolderKanban, MoreHorizontal, Pencil, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { textToDoc } from "../core/markdown";
import { NotesWorkspace } from "./Notes";
import { DiagramsGallery } from "./Diagrams";
import { QuickAdd } from "../components/QuickAdd";
import { PageHeader } from "../components/Shell";
import { TaskRow } from "../components/TaskRow";
import { Badge, Button, Card, EmptyState, IconButton, Input, Menu, MenuItem, Progress, SectionTitle, Select, Textarea } from "../components/ui";
import { addDaysISO, datePart, diffDays, formatShort, nowLocal, parseLocal, relativeDay, todayISO } from "../core/dates";
import { newId } from "../core/ids";
import { blankProject } from "../core/model";
import { eventOccurrencesOn, isOpen, isOverdue, projectProgress, PROJECT_STATUS_LABEL } from "../core/selectors";
import type { Project, Task } from "../core/types";
import { list, useEvents, useHub, useTasks } from "../store/hub";
import { useUi } from "../store/ui";

const STATUS_ORDER: Project["status"][] = ["active", "planned", "paused", "done", "archived"];

export function ProjectsPage() {
  const projects = useHub((s) => s.projects);
  const tasks = useTasks();
  const categories = useHub((s) => s.settings.categories);
  const navigate = useUi((s) => s.navigate);
  const setProjectDraft = useUi((s) => s.setProjectDraft);
  const [category, setCategory] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const today = todayISO();
  const groups = useMemo(() => {
    const all = list(projects).filter((p) => !category || p.categoryId === category);
    return STATUS_ORDER.filter((s) => showClosed || (s !== "done" && s !== "archived"))
      .map((s) => ({ status: s, items: all.filter((p) => p.status === s).sort((a, b) => (a.end ?? "9").localeCompare(b.end ?? "9")) }))
      .filter((g) => g.items.length);
  }, [projects, category, showClosed]);
  return (
    <div className="h-full overflow-y-auto">
      <PageHeader
        title="Progetti"
        icon={<FolderKanban size={22} />}
        actions={
          <>
            <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-44">
              <option value="">Tutte le categorie</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Button variant={showClosed ? "secondary" : "ghost"} onClick={() => setShowClosed(!showClosed)}>
              <Archive size={14} /> {showClosed ? "Nascondi chiusi" : "Mostra chiusi"}
            </Button>
            <Button variant="primary" onClick={() => setProjectDraft(blankProject())}>
              <Plus size={15} /> Nuovo progetto
            </Button>
          </>
        }
      />
      <div className="flex flex-col gap-6 px-8 pb-10">
        {groups.length === 0 && (
          <Card>
            <EmptyState icon={<FolderKanban size={24} />} title="Nessun progetto" text="Progetti di lavoro, università, certificazioni, viaggi: ognuno con attività, milestone, note e agenda." action={<Button variant="primary" onClick={() => setProjectDraft(blankProject())}>Crea il primo progetto</Button>} />
          </Card>
        )}
        {groups.map((g) => (
          <section key={g.status}>
            <SectionTitle count={g.items.length}>{PROJECT_STATUS_LABEL[g.status]}</SectionTitle>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
              {g.items.map((p) => {
                const prog = projectProgress(p, tasks);
                const own = tasks.filter((t) => t.projectId === p.id);
                const overdue = own.filter((t) => isOverdue(t)).length;
                const nextMs = p.milestones.filter((m) => !m.doneAt && m.date).sort((a, b) => a.date!.localeCompare(b.date!))[0];
                const cat = categories.find((c) => c.id === p.categoryId);
                return (
                  <button key={p.id} type="button" onClick={() => navigate({ page: "project", id: p.id })} className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-4 text-left transition-colors hover:bg-hover">
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-full" style={{ background: p.color }} />
                      <span className="flex-1 truncate text-[14.5px] font-semibold">{p.name}</span>
                      {cat && <Badge color={cat.color}>{cat.name}</Badge>}
                    </div>
                    {p.description && <div className="line-clamp-2 text-[12.5px] text-muted">{p.description}</div>}
                    <Progress value={prog.pct} color={p.color} />
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
                      <span className="tabular">
                        {prog.pct}% · {prog.done}/{prog.total} attività
                      </span>
                      {overdue > 0 && <span className="font-medium text-danger">{overdue} in ritardo</span>}
                      {p.end && <span className={clsx(p.end < today && p.status !== "done" && "text-danger")}>fine {relativeDay(p.end, today)}</span>}
                      {nextMs && (
                        <span className="inline-flex items-center gap-1">
                          <Diamond size={10} /> {nextMs.title} · {relativeDay(nextMs.date!, today)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ dettaglio

function Milestones({ project }: { project: Project }) {
  const update = useHub((s) => s.updateProject);
  const tasks = useTasks();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const today = todayISO();
  const ms = [...project.milestones].sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
  const add = () => {
    if (!title.trim()) return;
    update(project.id, { milestones: [...project.milestones, { id: newId().slice(-10), title: title.trim(), date: date || undefined }] });
    setTitle("");
    setDate("");
  };
  return (
    <div className="flex flex-col gap-1">
      {ms.map((m) => {
        const own = tasks.filter((t) => t.milestoneId === m.id);
        const open = own.filter(isOpen).length;
        const late = m.date && !m.doneAt && m.date < today;
        return (
          <div key={m.id} className="group flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-hover">
            <button
              type="button"
              title={m.doneAt ? "Segna come non raggiunta" : "Segna come raggiunta"}
              onClick={() => update(project.id, { milestones: project.milestones.map((x) => (x.id === m.id ? { ...x, doneAt: x.doneAt ? undefined : nowLocal() } : x)) })}
              style={{ color: m.doneAt ? "var(--ok)" : project.color }}
            >
              <Diamond size={15} fill={m.doneAt ? "currentColor" : "none"} />
            </button>
            <span className={clsx("flex-1 text-[13px]", m.doneAt && "text-faint line-through")}>{m.title}</span>
            <span className="text-[11.5px] text-muted">{own.length ? `${own.length - open}/${own.length} attività` : ""}</span>
            <input
              type="date"
              value={m.date ?? ""}
              onChange={(e) => update(project.id, { milestones: project.milestones.map((x) => (x.id === m.id ? { ...x, date: e.target.value || undefined } : x)) })}
              className={clsx("rounded bg-transparent px-1 text-[12px] outline-none", late ? "text-danger" : "text-muted")}
            />
            <IconButton title="Rimuovi milestone" className="opacity-0 group-hover:opacity-100" onClick={() => update(project.id, { milestones: project.milestones.filter((x) => x.id !== m.id) })}>
              <X size={13} />
            </IconButton>
          </div>
        );
      })}
      <div className="mt-1 flex gap-1.5">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="Nuova milestone" className="h-7" />
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-7 w-40" />
        <Button size="sm" onClick={add} disabled={!title.trim()}>
          Aggiungi
        </Button>
      </div>
    </div>
  );
}

function Timeline({ project, tasks }: { project: Project; tasks: Task[] }) {
  const today = todayISO();
  const dated = tasks.filter((t) => t.due || t.start || t.plannedStart);
  const dates = [today, project.start, project.end, ...project.milestones.map((m) => m.date), ...dated.flatMap((t) => [t.start, t.due && datePart(t.due), t.plannedStart && datePart(t.plannedStart)])].filter(Boolean) as string[];
  const from = addDaysISO(dates.reduce((a, b) => (a < b ? a : b)), -3);
  const to = addDaysISO(dates.reduce((a, b) => (a > b ? a : b)), 7);
  const days = Math.max(14, diffDays(to, from));
  const dayW = Math.max(8, Math.min(28, 900 / days));
  const W = days * dayW + 220;
  const x = (iso: string) => 220 + diffDays(iso, from) * dayW;
  const rows = dated.sort((a, b) => (a.start ?? a.due ?? "").localeCompare(b.start ?? b.due ?? ""));
  const rowH = 26;
  const H = 70 + (rows.length + 1) * rowH;
  const months: string[] = [];
  for (let d = from; d <= to; d = addDaysISO(d, 1)) if (d.endsWith("-01") || d === from) months.push(d);
  if (!dated.length && !project.milestones.length) return <EmptyState title="Timeline vuota" text="Aggiungi date alle attività o milestone al progetto per vederle qui." />;
  return (
    <div className="overflow-x-auto">
      <svg width={W} height={H} className="text-[11px]" role="img" aria-label={`Timeline del progetto ${project.name}`}>
        {months.map((m) => (
          <g key={m}>
            <line x1={x(m)} x2={x(m)} y1={20} y2={H} stroke="var(--line)" />
            <text x={x(m) + 4} y={14} fill="var(--muted)" style={{ textTransform: "capitalize" }}>
              {parseLocal(m).toLocaleDateString("it-IT", { month: "short", year: "2-digit" })}
            </text>
          </g>
        ))}
        <line x1={x(today)} x2={x(today)} y1={20} y2={H} stroke="var(--danger)" strokeDasharray="3 3" />
        <text x={x(today) + 3} y={30} fill="var(--danger)">
          oggi
        </text>
        {project.start && project.end && <rect x={x(project.start)} y={38} width={Math.max(4, x(project.end) - x(project.start))} height={8} rx={4} fill={project.color} opacity={0.35} />}
        <text x={8} y={46} fill="var(--text)" fontWeight={600}>
          Progetto
        </text>
        {project.milestones
          .filter((m) => m.date)
          .map((m) => (
            <g key={m.id}>
              <rect x={x(m.date!) - 5} y={37} width={10} height={10} transform={`rotate(45 ${x(m.date!)} 42)`} fill={m.doneAt ? "var(--ok)" : project.color} />
              <title>{`${m.title} · ${formatShort(m.date!)}`}</title>
            </g>
          ))}
        {rows.map((t, i) => {
          const y = 64 + i * rowH;
          const end = t.due ? datePart(t.due) : t.plannedStart ? datePart(t.plannedStart) : t.start!;
          const start = t.start ?? (t.plannedStart ? datePart(t.plannedStart) : end);
          const done = t.status === "done";
          const late = isOverdue(t);
          const color = done ? "var(--ok)" : late ? "var(--danger)" : project.color;
          return (
            <g key={t.id}>
              <text x={8} y={y + 13} fill={done ? "var(--faint)" : "var(--text)"} style={{ textDecoration: done ? "line-through" : undefined }}>
                {t.title.length > 30 ? t.title.slice(0, 29) + "…" : t.title}
              </text>
              {start < end ? <rect x={x(start)} y={y + 4} width={Math.max(6, x(end) - x(start) + dayW)} height={12} rx={6} fill={color} opacity={0.75} /> : <circle cx={x(end) + dayW / 2} cy={y + 10} r={5} fill={color} />}
              <title>{`${t.title}${t.due ? " · scadenza " + formatShort(datePart(t.due)) : ""}`}</title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ProjectPage({ id }: { id: string }) {
  const project = useHub((s) => s.projects[id]);
  const allTasks = useTasks();
  const events = useEvents();
  const updateProject = useHub((s) => s.updateProject);
  const remove = useHub((s) => s.remove);
  const addNote = useHub((s) => s.addNote);
  const navigate = useUi((s) => s.navigate);
  const setProjectDraft = useUi((s) => s.setProjectDraft);
  const confirm = useUi((s) => s.confirm);
  const [tab, setTab] = useState<"overview" | "timeline" | "agenda" | "notes" | "diagrams">("overview");
  const [showDone, setShowDone] = useState(false);
  const [notePage, setNotePage] = useState<string | undefined>();
  // La documentazione testuale della versione precedente diventa una pagina del progetto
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
  const tasks = useMemo(() => allTasks.filter((t) => t.projectId === id && !t.parentId), [allTasks, id]);
  if (!project) return <EmptyState title="Progetto non trovato" action={<Button onClick={() => navigate({ page: "projects" })}>Torna ai progetti</Button>} />;
  const prog = projectProgress(project, allTasks);
  const today = todayISO();
  const visible = tasks.filter((t) => showDone || isOpen(t)).sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || (a.due ?? "9").localeCompare(b.due ?? "9") || b.priority - a.priority);
  const byMilestone = [...project.milestones.map((m) => ({ key: m.id, title: m.title, items: visible.filter((t) => t.milestoneId === m.id) })), { key: "", title: project.milestones.length ? "Senza milestone" : "", items: visible.filter((t) => !t.milestoneId || !project.milestones.some((m) => m.id === t.milestoneId)) }].filter((g) => g.items.length);
  const agenda = (() => {
    const out: { date: string; label: string; kind: string; onClick: () => void }[] = [];
    for (let i = 0; i < 60; i++) {
      const d = addDaysISO(today, i);
      for (const o of eventOccurrencesOn(events, d)) if (o.event.projectId === id && datePart(o.start) === d) out.push({ date: d, label: `${o.event.allDay ? "" : o.start.slice(11, 16) + " "}${o.event.title}`, kind: "Evento", onClick: () => useUi.getState().openEditor({ collection: "events", id: o.event.id }) });
    }
    for (const t of tasks) if (isOpen(t) && t.due) out.push({ date: datePart(t.due), label: t.title, kind: isOverdue(t) ? "In ritardo" : "Scadenza", onClick: () => useUi.getState().openEditor({ collection: "tasks", id: t.id }) });
    for (const m of project.milestones) if (m.date && !m.doneAt) out.push({ date: m.date, label: m.title, kind: "Milestone", onClick: () => setTab("overview") });
    return out.sort((a, b) => a.date.localeCompare(b.date));
  })();
  const cat = useHub.getState().settings.categories.find((c) => c.id === project.categoryId);

  return (
    <div className="h-full overflow-y-auto">
      <div className="px-8 pb-2 pt-7">
        <div className="flex items-start gap-3">
          <span className="mt-2 h-4 w-4 rounded-full" style={{ background: project.color }} />
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] font-semibold tracking-tight">{project.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
              <Badge color={project.status === "active" ? "var(--ok)" : undefined}>{PROJECT_STATUS_LABEL[project.status]}</Badge>
              {cat && <Badge color={cat.color}>{cat.name}</Badge>}
              {project.start && <span>dal {formatShort(project.start)}</span>}
              {project.end && <span className={clsx(project.end < today && project.status !== "done" && "font-medium text-danger")}>fine prevista {formatShort(project.end)}</span>}
            </div>
          </div>
          <Button onClick={() => setProjectDraft(project)}>
            <Pencil size={14} /> Modifica
          </Button>
          <Menu
            align="right"
            trigger={(open) => (
              <IconButton title="Altre azioni" onClick={open} className="h-8 w-8">
                <MoreHorizontal size={16} />
              </IconButton>
            )}
          >
            {(close) => (
              <>
                {project.status !== "done" && (
                  <MenuItem onClick={() => (close(), updateProject(id, { status: "done" }))} icon={<Diamond size={14} />}>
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
                    const ok = await confirm({ title: "Eliminare il progetto?", message: `«${project.name}» finirà nel cestino. Le ${tasks.length} attività restano, senza progetto.`, confirmLabel: "Elimina", danger: true });
                    if (!ok) return;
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
        <div className="mt-4 flex items-center gap-3">
          <div className="flex-1">
            <Progress value={prog.pct} color={project.color} />
          </div>
          <span className="text-[12.5px] tabular text-muted">
            {prog.pct}% · {prog.done}/{prog.total}
          </span>
        </div>
        <div className="mt-4 flex gap-1 border-b border-line">
          {(
            [
              ["overview", "Attività e milestone"],
              ["timeline", "Timeline"],
              ["agenda", "Agenda"],
              ["notes", "Note e documentazione"],
              ["diagrams", "Diagrammi"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={clsx("-mb-px border-b-2 px-3 py-2 text-[13px]", tab === k ? "border-accent font-medium text-accent" : "border-transparent text-muted hover:text-text")}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="px-8 pb-10 pt-4">
        {tab === "overview" && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="flex flex-col gap-4">
              <QuickAdd mode="task" defaults={{ projectId: id, categoryId: project.categoryId }} placeholder={`Aggiungi un'attività a ${project.name}…`} />
              {byMilestone.length === 0 && (
                <Card>
                  <EmptyState title="Nessuna attività aperta" text="Aggiungi la prima attività con il campo qui sopra." />
                </Card>
              )}
              {byMilestone.map((g) => (
                <section key={g.key || "none"}>
                  {g.title && (
                    <SectionTitle count={g.items.length}>
                      <span className="inline-flex items-center gap-1.5">
                        {g.key && <Diamond size={12} style={{ color: project.color }} />}
                        {g.title}
                      </span>
                    </SectionTitle>
                  )}
                  <Card className="p-1">
                    {g.items.map((t) => (
                      <TaskRow key={t.id} task={t} showProject={false} />
                    ))}
                  </Card>
                </section>
              ))}
              <button type="button" className="self-start text-[12px] text-muted hover:text-text" onClick={() => setShowDone(!showDone)}>
                {showDone ? "Nascondi completate" : `Mostra completate (${tasks.filter((t) => !isOpen(t)).length})`}
              </button>
            </div>
            <div className="flex flex-col gap-4">
              <Card className="p-4">
                <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-wide text-muted">Milestone</div>
                <Milestones project={project} />
              </Card>
              <Card className="p-4">
                <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-wide text-muted">Obiettivi</div>
                <Textarea key={project.rev} defaultValue={project.goals} rows={4} placeholder="Cosa deve essere vero quando il progetto è finito?" onBlur={(e) => e.target.value !== project.goals && updateProject(id, { goals: e.target.value })} />
                {project.description && <p className="mt-3 text-[12.5px] text-muted">{project.description}</p>}
              </Card>
            </div>
          </div>
        )}
        {tab === "timeline" && (
          <Card className="p-4">
            <Timeline project={project} tasks={allTasks.filter((t) => t.projectId === id)} />
          </Card>
        )}
        {tab === "agenda" && (
          <Card className="p-2">
            {agenda.length === 0 ? (
              <EmptyState icon={<CalendarDays size={22} />} title="Nessuna data in agenda" text="Eventi, scadenze e milestone del progetto compaiono qui in ordine cronologico." />
            ) : (
              agenda.map((a, i) => (
                <button key={i} type="button" onClick={a.onClick} className="flex w-full items-center gap-4 rounded-md px-3 py-2 text-left text-[13px] hover:bg-hover">
                  <span className={clsx("w-28 capitalize", a.date < today ? "text-danger" : "text-muted")}>{relativeDay(a.date, today)}</span>
                  <Badge color={a.kind === "In ritardo" ? "var(--danger)" : a.kind === "Milestone" ? project.color : undefined}>{a.kind}</Badge>
                  <span className="flex-1">{a.label}</span>
                </button>
              ))
            )}
          </Card>
        )}
        {tab === "diagrams" && <DiagramsGallery projectId={id} />}
        {tab === "notes" && (
          <div className="h-[calc(100vh-260px)] min-h-[420px] overflow-hidden rounded-xl border border-line">
            <NotesWorkspace projectId={id} selectedId={notePage} onSelect={setNotePage} />
          </div>
        )}
      </div>
    </div>
  );
}

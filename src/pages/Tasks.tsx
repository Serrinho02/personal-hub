import clsx from "clsx";
import { Check, CheckCircle2, ChevronDown, ChevronRight, Columns3, Flag, FolderOpen, FolderX, List, ListChecks, PartyPopper, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNow } from "../components/hooks";
import { QuickAdd } from "../components/QuickAdd";
import { TaskBoard, type BoardBy } from "../components/TaskBoard";
import { TaskRow } from "../components/TaskRow";
import { addDaysISO, datePart, diffDays, formatDayHeader, formatLong, todayISO } from "../core/dates";
import { isOpen, isOverdue, PRIORITY_LABEL } from "../core/selectors";
import { expandSelection, projectTree, withDescendants } from "../core/projectTree";
import { applyFilter, EMPTY_FILTER, isFiltered, matchPriorities, matchProjects, matchWhen, toggle, type TaskFilter, type When } from "../core/taskFilter";
import { Menu, PRIORITY_COLORS } from "../components/ui";
import type { Priority, Task } from "../core/types";
import { useHub, useTasks } from "../store/hub";

const FILTER_KEY = "ph-task-filter";
function loadFilter(): TaskFilter {
  try {
    const f = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "null");
    if (f && typeof f === "object") return { when: ["all", "today", "nodate"].includes(f.when) ? f.when : "all", projects: Array.isArray(f.projects) ? f.projects.map(String) : [], priorities: Array.isArray(f.priorities) ? f.priorities.filter((n: unknown) => typeof n === "number" && n >= 0 && n <= 4) : [] };
  } catch {
    /* preferenza solo locale */
  }
  return EMPTY_FILTER;
}

/** Ordine dentro un gruppo: orario, poi priorità, poi ordine di inserimento. */
const byDue = (a: Task, b: Task) => (a.due ?? "9").localeCompare(b.due ?? "9") || b.priority - a.priority || a.createdAt.localeCompare(b.createdAt);
const byPriority = (a: Task, b: Task) => b.priority - a.priority || a.createdAt.localeCompare(b.createdAt);

interface Group {
  key: string;
  title: string;
  tone?: "danger" | "accent";
  tasks: Task[];
}

export function groupTasks(open: Task[], now: Date): Group[] {
  const today = todayISO(now);
  const tomorrow = addDaysISO(today, 1);
  const week = addDaysISO(today, 7);
  const overdue = open.filter((t) => isOverdue(t, now)).sort(byDue);
  const rest = open.filter((t) => !isOverdue(t, now));
  const todayT = rest.filter((t) => t.due && datePart(t.due) <= today).sort(byDue);
  const tomorrowT = rest.filter((t) => t.due && datePart(t.due) === tomorrow).sort(byDue);
  const weekT = rest.filter((t) => t.due && datePart(t.due) > tomorrow && datePart(t.due) <= week).sort(byDue);
  const laterT = rest.filter((t) => t.due && datePart(t.due) > week).sort(byDue);
  const noDate = rest.filter((t) => !t.due).sort(byPriority);
  return [
    { key: "overdue", title: "In ritardo", tone: "danger" as const, tasks: overdue },
    { key: "today", title: "Oggi", tone: "accent" as const, tasks: todayT },
    { key: "tomorrow", title: "Domani", tasks: tomorrowT },
    { key: "week", title: "Prossimi 7 giorni", tasks: weekT },
    { key: "later", title: "Più avanti", tasks: laterT },
    { key: "nodate", title: "Senza scadenza", tasks: noDate },
  ].filter((g) => g.tasks.length);
}

function Section({ group, now, showProject }: { group: Group; now: Date; showProject: boolean }) {
  const today = todayISO(now);
  // nei gruppi su più giorni mostra l'intestazione del giorno
  const multiDay = group.key === "week" || group.key === "later";
  let lastDay = "";
  return (
    <section className="anim-fade">
      <div className="mb-1.5 flex items-center gap-2 px-3">
        <span className={clsx("text-[12px] font-bold uppercase tracking-[0.08em]", group.tone === "danger" ? "text-danger" : group.tone === "accent" ? "text-accent" : "text-muted")}>{group.title}</span>
        <span className="text-[12px] font-medium text-faint tabular">{group.tasks.length}</span>
      </div>
      <div className="card p-1.5">
        {group.tasks.map((t) => {
          const day = t.due ? datePart(t.due) : "";
          const header = multiDay && day !== lastDay ? day : null;
          lastDay = day;
          return (
            <div key={t.id}>
              {header && <div className="px-3 pb-0.5 pt-2 text-[11.5px] font-semibold text-faint first:pt-1">{diffDays(today, header) < 7 ? formatDayHeader(header) : formatLong(header)}</div>}
              <TaskRow task={t} now={now} showProject={showProject} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Pulsante a tendina per un filtro a scelta multipla: mostra cosa è scelto e si azzera con la ×. */
function FilterMenu({ label, icon, summary, color, onClear, children, width = 240 }: { label: string; icon: ReactNode; summary?: string; color?: string; onClear?: () => void; children: ReactNode; width?: number }) {
  const active = !!summary;
  const tint = color ?? "var(--accent)";
  return (
    <Menu
      width={width}
      trigger={(open) => (
        <span
          className={clsx("flex h-8 items-center rounded-xl border text-[12.5px] font-medium transition-colors", active ? "" : "border-line bg-panel text-muted hover:text-text")}
          style={active ? { borderColor: `color-mix(in srgb, ${tint} 40%, transparent)`, background: `color-mix(in srgb, ${tint} 11%, var(--panel))`, color: "var(--text)" } : undefined}
        >
          <button type="button" onClick={open} aria-haspopup="menu" aria-label={active ? `${label}: ${summary}` : label} className="flex h-full items-center gap-1.5 pl-2.5 pr-2">
            <span style={active ? { color: tint } : undefined} className="flex">
              {icon}
            </span>
            {active ? (
              <>
                <span className="text-muted">{label}:</span>
                <span className="max-w-[160px] truncate font-semibold">{summary}</span>
              </>
            ) : (
              label
            )}
            {!active && <ChevronDown size={13} className="opacity-60" />}
          </button>
          {onClear && (
            <button type="button" onClick={onClear} aria-label={`Togli il filtro ${label.toLowerCase()}`} title="Togli il filtro" className="mr-1 flex h-6 w-6 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-text">
              <X size={12} />
            </button>
          )}
        </span>
      )}
    >
      {() => (
        <div role="menu" aria-label={label}>
          <div className="px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">{label} · puoi sceglierne più di uno</div>
          {children}
        </div>
      )}
    </Menu>
  );
}

function CheckItem({ checked, onClick, count, indent = 0, title, children }: { checked: boolean; onClick: () => void; count: number; indent?: number; title?: string; children: ReactNode }) {
  return (
    <button type="button" role="menuitemcheckbox" aria-checked={checked} onClick={onClick} title={title} className={clsx("flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-[13px] hover:bg-hover", checked && "bg-accent-soft/60")} style={{ paddingLeft: 8 + indent * 14 }}>
      <span className={clsx("flex h-4 w-4 shrink-0 items-center justify-center rounded border", checked ? "border-accent bg-accent text-white" : "border-line bg-panel")}>{checked && <Check size={11} strokeWidth={3} />}</span>
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <span className="text-[11.5px] tabular text-faint">{count}</span>
    </button>
  );
}

function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; name?: string; icon?: ReactNode }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 gap-0.5 rounded-xl bg-panel-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          aria-label={o.name}
          onClick={() => onChange(o.value)}
          className={clsx("flex h-7 items-center gap-1.5 rounded-[10px] px-2.5 text-[12.5px] font-medium transition-all", value === o.value ? "bg-panel text-accent shadow-[0_1px_2px_rgba(0,0,0,.06),0_4px_12px_-6px_rgba(0,0,0,.2)]" : "text-muted hover:text-text")}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function useStoredString<T extends string>(key: string, allowed: readonly T[], init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key) as T | null;
      return raw && allowed.includes(raw) ? raw : init;
    } catch {
      return init;
    }
  });
  return [
    v,
    (n: T) => {
      setV(n);
      try {
        localStorage.setItem(key, n);
      } catch {
        /* preferenza solo locale */
      }
    },
  ];
}

function ProgressRing({ done, total }: { done: number; total: number }) {
  const pct = total ? done / total : 0;
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-3" title={`${done} di ${total} attività di oggi completate`}>
      <svg width="56" height="56" viewBox="0 0 56 56" className="-rotate-90">
        <defs>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--accent)" />
            <stop offset="1" stopColor="var(--accent-2)" />
          </linearGradient>
        </defs>
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--line)" strokeWidth="5" />
        <circle cx="28" cy="28" r={r} fill="none" stroke="url(#ring)" strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: "stroke-dashoffset .5s ease" }} />
      </svg>
      <div className="leading-tight">
        <div className="text-[20px] font-bold tabular">
          {done}
          <span className="text-faint">/{total}</span>
        </div>
        <div className="text-[11.5px] text-muted">fatte oggi</div>
      </div>
    </div>
  );
}

export function TasksPage() {
  const tasks = useTasks();
  const projects = useHub((s) => s.projects);
  const userName = useHub((s) => s.settings.userName);
  const now = useNow(30_000);
  const [filter, setFilterState] = useState<TaskFilter>(loadFilter);
  const setFilter = (f: TaskFilter) => {
    setFilterState(f);
    try {
      localStorage.setItem(FILTER_KEY, JSON.stringify(f));
    } catch {
      /* preferenza solo locale */
    }
  };
  const setWhen = (when: When) => setFilter({ ...filter, when });
  const [showDone, setShowDone] = useState(false);
  const [view, setView] = useStoredString("ph-task-view", ["list", "board"] as const, "list");
  const [boardBy, setBoardBy] = useStoredString<BoardBy>("ph-task-board", ["due", "project", "priority"] as const, "due");
  const board = view === "board";
  const inputRef = useRef<HTMLInputElement>(null);
  const today = todayISO(now);

  // "N" o "/" per scrivere subito una nuova attività
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "n" || e.key === "/") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const top = useMemo(() => tasks.filter((t) => !t.parentId), [tasks]);
  const open = useMemo(() => top.filter(isOpen), [top]);
  const counts = useMemo(
    () => ({
      all: open.length,
      today: open.filter((t) => t.due && datePart(t.due) <= today).length,
      nodate: open.filter((t) => !t.due).length,
    }),
    [open, today],
  );
  // un progetto scelto comprende anche i suoi sottoprogetti
  const eff = useMemo(() => ({ ...filter, projects: expandSelection(filter.projects, projects) }), [filter, projects]);
  const filtered = useMemo(() => applyFilter(open, eff, today), [open, eff, today]);
  // i numeri di ogni pulsante tengono conto degli altri filtri attivi
  const countFor = (f: Partial<TaskFilter>) => applyFilter(open, { ...eff, ...f }, today).length;
  const priorityCount = (p: Priority) => open.filter((t) => t.priority === p && matchWhen(t, filter.when, today) && matchProjects(t, eff.projects)).length;
  const projectCount = (id: string) => {
    const ids = id ? withDescendants(id, projects) : [""];
    return open.filter((t) => ids.includes(t.projectId ?? "") && matchWhen(t, filter.when, today) && matchPriorities(t, filter.priorities)).length;
  };
  const groups = useMemo(() => groupTasks(filtered, now), [filtered, now]);
  const doneToday = top.filter((t) => t.status === "done" && t.completedAt && datePart(t.completedAt) === today);
  const dueToday = open.filter((t) => t.due && datePart(t.due) <= today).length + doneToday.length;
  const recentDone = useMemo(
    () =>
      top
        .filter((t) => (t.status === "done" || t.status === "cancelled") && t.completedAt && datePart(t.completedAt) >= addDaysISO(today, -7))
        .filter((t) => matchProjects(t, eff.projects) && matchPriorities(t, filter.priorities))
        .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
    [top, today, filter, eff],
  );
  const projectList = projectTree(projects, (p) => (p.status !== "archived" && p.status !== "done" && open.some((t) => t.projectId === p.id)) || filter.projects.includes(p.id));
  const hasNoProject = open.some((t) => !t.projectId) || filter.projects.includes("");
  // un solo progetto scelto: le nuove attività finiscono lì
  const project = filter.projects.length === 1 && filter.projects[0] ? projects[filter.projects[0]] : undefined;
  const filteredAny = isFiltered(filter);
  const hour = now.getHours();
  const greeting = hour < 5 ? "Buonanotte" : hour < 12 ? "Buongiorno" : hour < 18 ? "Buon pomeriggio" : "Buonasera";

  return (
    <div className="h-full overflow-y-auto">
      <div className={clsx("mx-auto px-10 pt-10", board ? "max-w-none pb-6" : "max-w-[880px] pb-28")}>
        <div className={clsx(board && "mx-auto max-w-[1080px]")}>
        <header className="mb-7 flex items-end gap-6">
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-semibold uppercase tracking-[0.1em] text-faint">{formatLong(today)}</div>
            <h1 className="mt-1 text-[32px] font-bold leading-tight tracking-tight">
              {greeting}
              {userName ? (
                <>
                  , <span className="grad-text">{userName}</span>
                </>
              ) : null}
            </h1>
            <p className="mt-1 text-[14px] text-muted">
              {counts.all === 0 ? "Niente in sospeso." : `${counts.all} ${counts.all === 1 ? "attività aperta" : "attività aperte"}`}
              {groups.find((g) => g.key === "overdue") && <span className="font-medium text-danger"> · {groups.find((g) => g.key === "overdue")!.tasks.length} in ritardo</span>}
            </p>
          </div>
          {dueToday > 0 && <ProgressRing done={doneToday.length} total={dueToday} />}
        </header>

        <QuickAdd big autoFocus inputRef={inputRef} defaults={project ? { projectId: project.id } : undefined} placeholder={project ? `Nuova attività in ${project.name}…` : undefined} />
        <p className={clsx("mt-2 px-1 text-[11.5px] text-faint", board && "hidden")}>
          <span className="font-medium">#</span> progetto · <span className="font-medium">!</span> o <span className="font-medium">-</span> quando ricevere il promemoria (Tab per completare) · capisce anche «domani alle 15», «ogni lunedì» · incolla o trascina immagini e file · tasto <span className="font-medium">N</span> per tornare qui
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Filtri">
          <Segmented
            label="Quando"
            value={filter.when}
            onChange={setWhen}
            options={[
              { value: "all", label: <>Tutte <span className="tabular opacity-55">{countFor({ when: "all" })}</span></>, name: "Tutte" },
              { value: "today", label: <>Oggi <span className="tabular opacity-55">{countFor({ when: "today" })}</span></>, name: "Oggi" },
              { value: "nodate", label: <>Senza data <span className="tabular opacity-55">{countFor({ when: "nodate" })}</span></>, name: "Senza data" },
            ]}
          />
          {(projectList.length > 0 || hasNoProject) && (
            <FilterMenu
              label="Progetto"
              icon={<FolderOpen size={14} />}
              summary={filter.projects.length === 0 ? undefined : filter.projects.length === 1 ? (filter.projects[0] ? projects[filter.projects[0]]?.name ?? "1 progetto" : "Senza progetto") : `${filter.projects.length} progetti`}
              color={filter.projects.length === 1 && filter.projects[0] ? projects[filter.projects[0]]?.color : undefined}
              onClear={filter.projects.length ? () => setFilter({ ...filter, projects: [] }) : undefined}
              width={300}
            >
              {projectList.map(({ project: p, depth, hasChildren }) => (
                <CheckItem key={p.id} checked={filter.projects.includes(p.id)} onClick={() => setFilter({ ...filter, projects: toggle(filter.projects, p.id) })} count={projectCount(p.id)} indent={depth} title={hasChildren ? "Comprende i sottoprogetti" : undefined}>
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />
                  <span className="truncate">{p.name}</span>
                </CheckItem>
              ))}
              {hasNoProject && (
                <CheckItem checked={filter.projects.includes("")} onClick={() => setFilter({ ...filter, projects: toggle(filter.projects, "") })} count={projectCount("")}>
                  <FolderX size={13} className="shrink-0 text-muted" />
                  <span>Senza progetto</span>
                </CheckItem>
              )}
            </FilterMenu>
          )}
          <FilterMenu
            label="Priorità"
            icon={<Flag size={14} />}
            summary={filter.priorities.length === 0 ? undefined : filter.priorities.length === 1 ? (filter.priorities[0] ? PRIORITY_LABEL[filter.priorities[0]] : "Nessuna") : `${filter.priorities.length} priorità`}
            color={filter.priorities.length === 1 && filter.priorities[0] ? PRIORITY_COLORS[filter.priorities[0]] : undefined}
            onClear={filter.priorities.length ? () => setFilter({ ...filter, priorities: [] }) : undefined}
          >
            {([4, 3, 2, 1, 0] as Priority[]).map((pr) => (
              <CheckItem key={pr} checked={filter.priorities.includes(pr)} onClick={() => setFilter({ ...filter, priorities: toggle(filter.priorities, pr) })} count={priorityCount(pr)}>
                <Flag size={13} className="shrink-0" style={{ color: PRIORITY_COLORS[pr] }} fill={pr ? PRIORITY_COLORS[pr] : "none"} />
                <span>{pr ? PRIORITY_LABEL[pr] : "Nessuna priorità"}</span>
              </CheckItem>
            ))}
          </FilterMenu>
          <span className="flex-1" />
          {board && (
            <Segmented
              label="Colonne della bacheca"
              value={boardBy}
              onChange={setBoardBy}
              options={[
                { value: "due", label: "Scadenza" },
                { value: "project", label: "Progetto" },
                { value: "priority", label: "Priorità" },
              ]}
            />
          )}
          <Segmented
            label="Vista"
            value={view}
            onChange={setView}
            options={[
              { value: "list", label: "Elenco", icon: <List size={14} /> },
              { value: "board", label: "Bacheca", icon: <Columns3 size={14} /> },
            ]}
          />
        </div>
        {filteredAny && (
          <p className={clsx("mt-2 px-1 text-[12px] text-muted", board && "text-center")} aria-live="polite">
            Stai vedendo <b className="font-semibold text-text tabular">{filtered.length}</b> di {counts.all} attività aperte
            {filter.when !== "all" && <> · {filter.when === "today" ? "in scadenza oggi o in ritardo" : "senza data"}</>}
            {filter.projects.length > 0 && <> · {filter.projects.map((id) => (id ? projects[id]?.name : "senza progetto")).filter(Boolean).join(", ")}</>}
            {filter.priorities.length > 0 && <> · priorità {filter.priorities.map((p) => (p ? PRIORITY_LABEL[p] : "nessuna").toLowerCase()).join(", ")}</>}
            <button type="button" onClick={() => setFilter(EMPTY_FILTER)} className="ml-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 align-middle font-medium text-accent hover:bg-hover" title="Mostra di nuovo tutte le attività aperte">
              <X size={12} /> Azzera filtri
            </button>
          </p>
        )}

        </div>
        {board && (
          <div className="mt-6">
            <TaskBoard tasks={filtered} by={boardBy} now={now} selectedProjects={filter.projects} />
          </div>
        )}
        <div className={clsx("mt-6 flex-col gap-6", board ? "hidden" : "flex")}>
          {groups.map((g) => (
            <Section key={g.key} group={g} now={now} showProject={!project} />
          ))}
          {groups.length === 0 && (
            <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center">
              <div className="grad flex h-12 w-12 items-center justify-center rounded-2xl text-white">{counts.all === 0 && tasks.length > 0 ? <PartyPopper size={22} /> : <ListChecks size={22} />}</div>
              <div className="mt-1 text-[15px] font-semibold">{counts.all === 0 && tasks.length > 0 ? "Tutto fatto!" : !filteredAny ? "Nessuna attività" : "Niente qui"}</div>
              <div className="max-w-sm text-[13px] text-muted">{!filteredAny ? "Scrivi nel campo qui sopra cosa devi fare e premi Invio." : "Nessuna attività aperta con questo filtro."}</div>
            </div>
          )}
          {recentDone.length > 0 && (
            <section>
              <button type="button" onClick={() => setShowDone(!showDone)} className="mb-1.5 flex items-center gap-1.5 px-3 text-[12px] font-bold uppercase tracking-[0.08em] text-muted hover:text-text">
                {showDone ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <CheckCircle2 size={13} className="text-ok" /> Completate negli ultimi 7 giorni
                <span className="font-medium text-faint tabular">{recentDone.length}</span>
              </button>
              {showDone && (
                <div className="card p-1.5 opacity-80">
                  {recentDone.map((t) => (
                    <TaskRow key={t.id} task={t} now={now} showProject={!project} />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

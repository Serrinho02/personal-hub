import clsx from "clsx";
import { CheckCircle2, ChevronDown, ChevronRight, ListChecks, PartyPopper } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNow } from "../components/hooks";
import { QuickAdd } from "../components/QuickAdd";
import { TaskRow } from "../components/TaskRow";
import { addDaysISO, datePart, diffDays, formatDayHeader, formatLong, todayISO } from "../core/dates";
import { isOpen, isOverdue } from "../core/selectors";
import type { Task } from "../core/types";
import { list, useHub, useTasks } from "../store/hub";

type Filter = "all" | "today" | "nodate" | `p:${string}`;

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

function Pill({ active, onClick, children, color }: { active: boolean; onClick: () => void; children: ReactNode; color?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx("flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-medium transition-all", active ? "border-transparent bg-text text-bg shadow-sm" : "border-line bg-panel/70 text-muted hover:text-text")}
    >
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  );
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
  const [filter, setFilter] = useState<Filter>("all");
  const [showDone, setShowDone] = useState(false);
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
  const filtered = useMemo(() => {
    if (filter === "today") return open.filter((t) => t.due && datePart(t.due) <= today);
    if (filter === "nodate") return open.filter((t) => !t.due);
    if (filter.startsWith("p:")) return open.filter((t) => t.projectId === filter.slice(2));
    return open;
  }, [open, filter, today]);
  const groups = useMemo(() => groupTasks(filtered, now), [filtered, now]);
  const doneToday = top.filter((t) => t.status === "done" && t.completedAt && datePart(t.completedAt) === today);
  const dueToday = open.filter((t) => t.due && datePart(t.due) <= today).length + doneToday.length;
  const recentDone = useMemo(
    () =>
      top
        .filter((t) => (t.status === "done" || t.status === "cancelled") && t.completedAt && datePart(t.completedAt) >= addDaysISO(today, -7))
        .filter((t) => !filter.startsWith("p:") || t.projectId === filter.slice(2))
        .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
    [top, today, filter],
  );
  const projectList = list(projects)
    .filter((p) => p.status !== "archived" && p.status !== "done" && open.some((t) => t.projectId === p.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const project = filter.startsWith("p:") ? projects[filter.slice(2)] : undefined;
  const hour = now.getHours();
  const greeting = hour < 5 ? "Buonanotte" : hour < 12 ? "Buongiorno" : hour < 18 ? "Buon pomeriggio" : "Buonasera";

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[880px] px-10 pb-28 pt-10">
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
        <p className="mt-2 px-1 text-[11.5px] text-faint">
          <span className="font-medium">#</span> progetto · <span className="font-medium">!</span> o <span className="font-medium">-</span> quando ricevere il promemoria (Tab per completare) · capisce anche «domani alle 15», «ogni lunedì» · incolla o trascina immagini e file · tasto <span className="font-medium">N</span> per tornare qui
        </p>

        <div className="mt-6 flex items-center gap-2 overflow-x-auto pb-1">
          <Pill active={filter === "all"} onClick={() => setFilter("all")}>
            Tutte <span className="opacity-60 tabular">{counts.all}</span>
          </Pill>
          <Pill active={filter === "today"} onClick={() => setFilter("today")}>
            Oggi <span className="opacity-60 tabular">{counts.today}</span>
          </Pill>
          <Pill active={filter === "nodate"} onClick={() => setFilter("nodate")}>
            Senza data <span className="opacity-60 tabular">{counts.nodate}</span>
          </Pill>
          {projectList.length > 0 && <span className="mx-1 h-5 w-px shrink-0 bg-line" />}
          {projectList.map((p) => (
            <Pill key={p.id} active={filter === `p:${p.id}`} color={p.color} onClick={() => setFilter(filter === `p:${p.id}` ? "all" : `p:${p.id}`)}>
              {p.name}
            </Pill>
          ))}
        </div>

        <div className="mt-6 flex flex-col gap-6">
          {groups.map((g) => (
            <Section key={g.key} group={g} now={now} showProject={!project} />
          ))}
          {groups.length === 0 && (
            <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center">
              <div className="grad flex h-12 w-12 items-center justify-center rounded-2xl text-white">{counts.all === 0 && tasks.length > 0 ? <PartyPopper size={22} /> : <ListChecks size={22} />}</div>
              <div className="mt-1 text-[15px] font-semibold">{counts.all === 0 && tasks.length > 0 ? "Tutto fatto!" : filter === "all" ? "Nessuna attività" : "Niente qui"}</div>
              <div className="max-w-sm text-[13px] text-muted">{filter === "all" ? "Scrivi nel campo qui sopra cosa devi fare e premi Invio." : "Nessuna attività aperta con questo filtro."}</div>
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

import clsx from "clsx";
import { Check, ClipboardCheck, Copy, FolderKanban, Hourglass, Inbox, Sparkles, Timer, TrendingUp } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { PageHeader } from "../components/Shell";
import { TaskRow } from "../components/TaskRow";
import { Badge, Button, Card, EmptyState, Progress } from "../components/ui";
import { addDaysISO, formatDayHeader, nowLocal, relativeDay, todayISO } from "../core/dates";
import { duplicateTasks, forgottenTasks, inactiveProjects, procrastinated, rescheduleSuggestions } from "../core/insights";
import { followUpDue, isOpen, isOverdue, weekLoad } from "../core/selectors";
import { list, useEvents, useHub, useTasks } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { InboxRow } from "./Lists";

interface Step {
  key: string;
  title: string;
  icon: ReactNode;
  count: number;
  hint: string;
  body: ReactNode;
}

export function ReviewPage() {
  const tasks = useTasks();
  const events = useEvents();
  const inbox = useHub((s) => s.inbox);
  const projects = useHub((s) => s.projects);
  const settings = useHub((s) => s.settings);
  const updateTask = useHub((s) => s.updateTask);
  const updateProject = useHub((s) => s.updateProject);
  const updateSettings = useHub((s) => s.updateSettings);
  const navigate = useUi((s) => s.navigate);
  const [step, setStep] = useState(0);
  const now = new Date();
  const today = todayISO(now);

  const d = useMemo(() => {
    const open = tasks.filter(isOpen);
    return {
      inbox: list(inbox).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      overdue: open.filter((t) => isOverdue(t, now)),
      suggestions: rescheduleSuggestions(tasks, events, settings, now),
      waiting: open.filter((t) => t.status === "waiting").sort((a, b) => Number(followUpDue(b, today)) - Number(followUpDue(a, today))),
      forgotten: forgottenTasks(tasks, settings, now),
      procrastinated: procrastinated(tasks),
      inactive: inactiveProjects(list(projects), tasks, settings, now),
      duplicates: duplicateTasks(tasks),
      week: weekLoad(tasks, events, settings, addDaysISO(today, 1), 7),
    };
  }, [tasks, events, inbox, projects, settings, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const steps: Step[] = [
    {
      key: "inbox",
      title: "Svuota l'Inbox",
      icon: <Inbox size={16} />,
      count: d.inbox.length,
      hint: "Trasforma ogni elemento in attività, nota o evento, oppure eliminalo.",
      body: d.inbox.length ? d.inbox.map((i) => <InboxRow key={i.id} item={i} />) : <Done text="Inbox vuota." />,
    },
    {
      key: "overdue",
      title: "Riprogramma ciò che è in ritardo",
      icon: <Timer size={16} />,
      count: d.overdue.length,
      hint: "Le proposte distribuiscono le attività sui giorni lavorativi più liberi.",
      body: d.overdue.length ? (
        <>
          <div className="mb-2 flex justify-end">
            <Button
              variant="primary"
              size="sm"
              onClick={async () => {
                for (const s of d.suggestions) await useHub.getState().snoozeTask(s.task.id, s.task.due && s.task.due.includes("T") ? s.date + s.task.due.slice(10) : s.date);
                toast("success", `${d.suggestions.length} attività riprogrammate`);
              }}
            >
              <Sparkles size={13} /> Applica tutte le proposte
            </Button>
          </div>
          {d.suggestions.map((s) => (
            <div key={s.task.id} className="flex items-center">
              <div className="flex-1">
                <TaskRow task={s.task} now={now} />
              </div>
              <Badge className="mr-2">→ {relativeDay(s.date, today)}</Badge>
            </div>
          ))}
        </>
      ) : (
        <Done text="Nessuna attività in ritardo." />
      ),
    },
    {
      key: "waiting",
      title: "Controlla le attese",
      icon: <Hourglass size={16} />,
      count: d.waiting.length,
      hint: "Hai ricevuto risposta? Serve un sollecito? Aggiorna stato o data di sollecito.",
      body: d.waiting.length ? d.waiting.map((t) => <TaskRow key={t.id} task={t} />) : <Done text="Niente in attesa." />,
    },
    {
      key: "stale",
      title: "Attività ferme o rimandate",
      icon: <Copy size={16} />,
      count: d.forgotten.length + d.procrastinated.length,
      hint: `Senza data e non toccate da ${settings.staleDays}+ giorni, o rinviate 3+ volte: pianificale, riducile o annullale.`,
      body:
        d.forgotten.length + d.procrastinated.length ? (
          <>
            {[...d.forgotten, ...d.procrastinated.filter((t) => !d.forgotten.includes(t))].map((t) => (
              <div key={t.id} className="flex items-center">
                <div className="flex-1">
                  <TaskRow task={t} />
                </div>
                <Button size="sm" variant="ghost" onClick={() => updateTask(t.id, { status: "cancelled", completedAt: nowLocal() })}>
                  Annulla attività
                </Button>
              </div>
            ))}
          </>
        ) : (
          <Done text="Nessuna attività dimenticata." />
        ),
    },
    {
      key: "projects",
      title: "Progetti inattivi",
      icon: <FolderKanban size={16} />,
      count: d.inactive.length,
      hint: "Ogni progetto attivo dovrebbe avere almeno un'attività successiva chiara.",
      body: d.inactive.length ? (
        d.inactive.map(({ project, idleDays, openTasks }) => (
          <div key={project.id} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-hover">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: project.color }} />
            <button type="button" className="flex-1 text-left text-[13.5px] font-medium hover:underline" onClick={() => navigate({ page: "project", id: project.id })}>
              {project.name}
            </button>
            <span className="text-[12px] text-muted">
              fermo da {idleDays} giorni · {openTasks} attività aperte
            </span>
            <Button size="sm" variant="ghost" onClick={() => updateProject(project.id, { status: "paused" })}>
              Metti in pausa
            </Button>
          </div>
        ))
      ) : (
        <Done text="Tutti i progetti attivi si stanno muovendo." />
      ),
    },
    {
      key: "duplicates",
      title: "Possibili duplicati",
      icon: <Copy size={16} />,
      count: d.duplicates.length,
      hint: "Attività aperte con titolo quasi identico. Unendole, la seconda viene annullata e le sue note copiate nella prima.",
      body: d.duplicates.length ? (
        d.duplicates.map(([a, b]) => (
          <div key={a.id + b.id} className="mb-2 rounded-lg border border-line p-1">
            <TaskRow task={a} compact />
            <TaskRow task={b} compact />
            <div className="flex justify-end p-1">
              <Button
                size="sm"
                onClick={async () => {
                  await updateTask(a.id, { notes: [a.notes, b.notes].filter(Boolean).join("\n\n"), checklist: [...a.checklist, ...b.checklist], tags: [...new Set([...a.tags, ...b.tags])] });
                  await updateTask(b.id, { status: "cancelled", completedAt: nowLocal(), notes: `${b.notes}\n\nUnita a «${a.title}»`.trim() });
                  toast("success", "Attività unite");
                }}
              >
                Unisci nella prima
              </Button>
            </div>
          </div>
        ))
      ) : (
        <Done text="Nessun duplicato trovato." />
      ),
    },
    {
      key: "week",
      title: "Prepara la prossima settimana",
      icon: <TrendingUp size={16} />,
      count: d.week.filter((l) => l.overloaded).length,
      hint: "Carico dei prossimi 7 giorni: sposta dal calendario ciò che rende una giornata sovraccarica.",
      body: (
        <div className="grid grid-cols-7 gap-2">
          {d.week.map((l) => {
            const pct = Math.round(((l.eventsMin + l.tasksMin) / Math.max(1, l.capacity)) * 100);
            return (
              <button key={l.date} type="button" onClick={() => navigate({ page: "calendar", id: l.date })} className={clsx("rounded-lg border p-2 text-left hover:bg-hover", l.overloaded ? "border-danger/50" : "border-line")}>
                <div className="text-[11.5px] capitalize text-muted">{formatDayHeader(l.date)}</div>
                <div className="my-1 text-[16px] font-semibold tabular">{pct}%</div>
                <Progress value={pct} color={l.overloaded ? "var(--danger)" : "var(--accent)"} />
              </button>
            );
          })}
        </div>
      ),
    },
  ];
  const cur = steps[step];
  return (
    <div className="h-full overflow-y-auto">
      <PageHeader
        title="Revisione settimanale"
        icon={<ClipboardCheck size={22} />}
        subtitle={settings.lastReview ? `Ultima revisione: ${relativeDay(settings.lastReview, today).toLowerCase()}` : "Dieci minuti a settimana per tenere il sistema affidabile."}
      />
      <div className="grid grid-cols-[240px_minmax(0,1fr)] gap-6 px-8 pb-10">
        <nav className="flex flex-col gap-1">
          {steps.map((s, i) => (
            <button key={s.key} type="button" onClick={() => setStep(i)} className={clsx("flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px]", i === step ? "bg-accent-soft font-medium text-accent" : "hover:bg-hover")}>
              <span className={clsx("flex h-5 w-5 items-center justify-center rounded-full text-[11px]", s.count === 0 ? "bg-ok text-white" : "bg-panel-2 text-muted")}>{s.count === 0 ? <Check size={12} /> : i + 1}</span>
              <span className="flex-1">{s.title}</span>
              {s.count > 0 && <span className="text-[11px] tabular text-faint">{s.count}</span>}
            </button>
          ))}
        </nav>
        <Card className="p-5">
          <div className="mb-1 flex items-center gap-2 text-[16px] font-semibold">
            {cur.icon} {cur.title}
          </div>
          <p className="mb-4 text-[12.5px] text-muted">{cur.hint}</p>
          <div className="flex flex-col">{cur.body}</div>
          <div className="mt-6 flex justify-between border-t border-line pt-4">
            <Button variant="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>
              Indietro
            </Button>
            {step < steps.length - 1 ? (
              <Button variant="primary" onClick={() => setStep(step + 1)}>
                Avanti
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={() => {
                  updateSettings({ lastReview: today });
                  toast("success", "Revisione completata. Buona settimana!");
                  navigate({ page: "today" });
                }}
              >
                <Check size={14} /> Concludi revisione
              </Button>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function Done({ text }: { text: string }) {
  return <EmptyState icon={<Check size={22} className="text-ok" />} title={text} />;
}

import clsx from "clsx";
import { AlarmClock, Bell, CalendarClock, ChevronDown, ChevronRight, Clock, FileText, Hourglass, Inbox, Sparkles, Sunrise, Target, Timer } from "lucide-react";
import { useMemo, useState } from "react";
import { useNow } from "../components/hooks";
import { QuickAdd } from "../components/QuickAdd";
import { PageHeader } from "../components/Shell";
import { TaskRow } from "../components/TaskRow";
import { Button, Card, EmptyState, Progress, SectionTitle } from "../components/ui";
import { addDaysISO, datePart, formatDayHeader, formatLong, formatWhen, parseLocal, relativeDay, todayISO } from "../core/dates";
import { forgottenTasks, overloadedDays } from "../core/insights";
import { reminderTime } from "../core/schedule";
import { computeFocus, eventOccurrencesOn, followUpDue, isOpen, isOverdue, nextEvent, projectProgress, weekLoad } from "../core/selectors";
import { list, useEvents, useHub, useTasks } from "../store/hub";
import { useUi } from "../store/ui";

function Countdown({ start, now }: { start: string; now: Date }) {
  const min = Math.round((parseLocal(start).getTime() - now.getTime()) / 60000);
  if (min <= 0) return <span className="font-semibold text-ok">in corso</span>;
  if (min < 60) return <span className="font-semibold text-warn">tra {min} min</span>;
  if (min < 24 * 60) return <span>tra {Math.floor(min / 60)} h {min % 60 ? `${min % 60} min` : ""}</span>;
  const days = Math.round(min / 1440);
  return <span>tra {days} {days === 1 ? "giorno" : "giorni"}</span>;
}

export function TodayPage() {
  const now = useNow(30_000);
  const tasks = useTasks();
  const events = useEvents();
  const settings = useHub((s) => s.settings);
  const projects = useHub((s) => s.projects);
  const inbox = useHub((s) => s.inbox);
  const notes = useHub((s) => s.notes);
  const navigate = useUi((s) => s.navigate);
  const setBriefing = useUi((s) => s.setBriefing);
  const openEditor = useUi((s) => s.openEditor);
  const [showOverflow, setShowOverflow] = useState(false);
  const today = todayISO(now);

  const d = useMemo(() => {
    const open = tasks.filter(isOpen);
    const focus = computeFocus(tasks, events, settings, projects, now);
    const overdue = open.filter((t) => isOverdue(t, now)).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
    const overdueIds = new Set(overdue.map((t) => t.id));
    const agenda = eventOccurrencesOn(events, today);
    const planned = open.filter((t) => t.plannedStart && datePart(t.plannedStart) === today).sort((a, b) => a.plannedStart!.localeCompare(b.plannedStart!));
    const followUps = open.filter((t) => followUpDue(t, today));
    const waiting = open.filter((t) => t.status === "waiting");
    const noDate = open.filter((t) => !t.due && !t.plannedStart && t.status !== "waiting" && !t.parentId);
    const forgotten = forgottenTasks(tasks, settings, now);
    const remindersToday = open
      .flatMap((t) => t.reminders.filter((r) => !r.firedAt).map((r) => ({ t, at: reminderTime(t, r, settings) })))
      .filter((x) => x.at && todayISO(x.at) === today)
      .sort((a, b) => a.at!.getTime() - b.at!.getTime());
    const week = weekLoad(tasks, events, settings, addDaysISO(today, 1), 7);
    const overloaded = overloadedDays(tasks, events, settings, now, 7);
    const activeProjects = list(projects)
      .filter((p) => p.status === "active")
      .map((p) => ({ p, prog: projectProgress(p, tasks) }))
      .sort((a, b) => (a.p.end ?? "9").localeCompare(b.p.end ?? "9"));
    const recentNotes = list(notes)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 4);
    return {
      focus: { ...focus, entries: focus.entries.filter((e) => !overdueIds.has(e.task.id)) },
      overdue,
      agenda,
      planned,
      followUps,
      waiting,
      noDate,
      forgotten,
      remindersToday,
      week,
      overloaded,
      activeProjects,
      recentNotes,
      next: nextEvent(events, now),
    };
  }, [tasks, events, settings, projects, notes, now, today]);

  const inboxCount = Object.keys(inbox).length;
  const hour = now.getHours();
  const greeting = hour < 12 ? "Buongiorno" : hour < 18 ? "Buon pomeriggio" : "Buonasera";

  return (
    <div className="h-full overflow-y-auto">
      <PageHeader
        title={`${greeting}, Nicola`}
        subtitle={<span className="capitalize">{formatLong(today)}</span>}
        actions={
          <Button onClick={() => setBriefing(true)}>
            <Sunrise size={15} /> Morning Briefing
          </Button>
        }
      />
      <div className="px-8 pb-10">
        <QuickAdd className="mb-6" />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-6">
            {d.overdue.length > 0 && (
              <section>
                <SectionTitle tone="danger" count={d.overdue.length}>
                  <span className="inline-flex items-center gap-1.5">
                    <AlarmClock size={14} /> In ritardo
                  </span>
                </SectionTitle>
                <Card className="border-danger/30 p-1">
                  {d.overdue.map((t) => (
                    <TaskRow key={t.id} task={t} now={now} />
                  ))}
                </Card>
              </section>
            )}
            <section>
              <SectionTitle
                count={d.focus.entries.length}
                action={
                  <span className="text-[11.5px] text-faint">
                    {d.focus.freeMin === 0 ? "Fuori dall'orario di lavoro" : `${Math.round((d.focus.plannedMin / 60) * 10) / 10} h stimate su ${Math.round((d.focus.freeMin / 60) * 10) / 10} h libere`}
                  </span>
                }
              >
                <span className="inline-flex items-center gap-1.5">
                  <Target size={14} /> Focus di oggi
                </span>
              </SectionTitle>
              <Card className="p-1">
                {d.focus.entries.length === 0 ? (
                  <EmptyState icon={<Sparkles size={22} />} title="Niente di urgente per oggi" text="Scegli qualcosa dalle attività senza data o pianifica la settimana dal calendario." />
                ) : (
                  d.focus.entries.map((e) => <TaskRow key={e.task.id} task={e.task} reasons={e.reasons} now={now} />)
                )}
                {d.focus.overflow.length > 0 && (
                  <>
                    <button type="button" onClick={() => setShowOverflow(!showOverflow)} className="flex w-full items-center gap-1.5 px-3 py-2 text-[12px] text-muted hover:text-text">
                      {showOverflow ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      Altre {d.focus.overflow.length} attività rilevanti (oltre la capacità di oggi)
                    </button>
                    {showOverflow && d.focus.overflow.map((e) => <TaskRow key={e.task.id} task={e.task} reasons={e.reasons} now={now} />)}
                  </>
                )}
              </Card>
            </section>

            <section>
              <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => navigate({ page: "upcoming" })}>Apri</Button>}>
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock size={14} /> Prossimi 7 giorni
                </span>
              </SectionTitle>
              <div className="grid grid-cols-7 gap-2">
                {d.week.map((l) => {
                  const pct = Math.round(((l.eventsMin + l.tasksMin) / Math.max(1, l.capacity)) * 100);
                  return (
                    <button
                      key={l.date}
                      type="button"
                      onClick={() => navigate({ page: "calendar", id: l.date })}
                      className={clsx("rounded-lg border bg-panel p-2.5 text-left transition-colors hover:bg-hover", l.overloaded ? "border-danger/50" : "border-line")}
                    >
                      <div className="text-[11.5px] font-medium capitalize text-muted">{formatDayHeader(l.date)}</div>
                      <div className="mt-1 text-[18px] font-semibold tabular">{l.count}</div>
                      <div className="mb-1.5 text-[10.5px] text-faint">{l.count === 1 ? "attività" : "attività"}</div>
                      <Progress value={pct} color={l.overloaded ? "var(--danger)" : pct > 75 ? "var(--warn)" : "var(--accent)"} />
                    </button>
                  );
                })}
              </div>
              {d.overloaded.length > 0 && (
                <div className="mt-2 flex items-center gap-2 rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
                  <AlarmClock size={14} />
                  Giornate sovraccariche: {d.overloaded.map((l) => relativeDay(l.date, today)).join(", ")}. Valuta di spostare qualcosa sui giorni più liberi.
                </div>
              )}
            </section>

            <section>
              <SectionTitle count={d.activeProjects.length} action={<Button size="sm" variant="ghost" onClick={() => navigate({ page: "projects" })}>Tutti</Button>}>
                Progetti attivi
              </SectionTitle>
              {d.activeProjects.length === 0 ? (
                <Card>
                  <EmptyState title="Nessun progetto attivo" text="Crea un progetto per raggruppare attività, milestone e note." />
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {d.activeProjects.slice(0, 6).map(({ p, prog }) => (
                    <button key={p.id} type="button" onClick={() => navigate({ page: "project", id: p.id })} className="rounded-lg border border-line bg-panel p-3 text-left hover:bg-hover">
                      <div className="mb-2 flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
                        <span className="flex-1 truncate text-[13.5px] font-medium">{p.name}</span>
                        <span className="text-[11.5px] tabular text-muted">{prog.pct}%</span>
                      </div>
                      <Progress value={prog.pct} color={p.color} />
                      <div className="mt-1.5 text-[11.5px] text-faint">
                        {prog.done}/{prog.total} attività{p.end ? ` · fine ${relativeDay(p.end, today)}` : ""}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="flex flex-col gap-5">
            <Card className="p-4">
              <div className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-muted">Prossimo appuntamento</div>
              {d.next ? (
                <button type="button" className="w-full text-left" onClick={() => openEditor({ collection: "events", id: d.next!.event.id })}>
                  <div className="text-[15px] font-semibold">{d.next.event.title}</div>
                  <div className="mt-0.5 text-[12.5px] text-muted">
                    {formatWhen(d.next.start)}–{d.next.end.slice(11, 16)} · <Countdown start={d.next.start} now={now} />
                  </div>
                  {d.next.event.location && <div className="mt-0.5 text-[12px] text-faint">{d.next.event.location}</div>}
                </button>
              ) : (
                <div className="text-[12.5px] text-faint">Nessun appuntamento nei prossimi 14 giorni.</div>
              )}
            </Card>

            <Card className="p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11.5px] font-semibold uppercase tracking-wide text-muted">Agenda di oggi</span>
                <Button size="sm" variant="ghost" onClick={() => navigate({ page: "calendar", id: today })}>
                  Calendario
                </Button>
              </div>
              {d.agenda.length + d.planned.length === 0 ? (
                <div className="text-[12.5px] text-faint">Giornata libera da appuntamenti e blocchi pianificati.</div>
              ) : (
                <div className="flex flex-col gap-1">
                  {[
                    ...d.agenda.map((o) => ({ key: o.event.id + o.start, start: o.event.allDay ? "" : o.start.slice(11, 16), end: o.event.allDay ? "" : o.end.slice(11, 16), title: o.event.title, kind: "event" as const, id: o.event.id })),
                    ...d.planned.map((t) => ({ key: t.id, start: t.plannedStart!.slice(11, 16), end: t.plannedEnd?.slice(11, 16) ?? "", title: t.title, kind: "task" as const, id: t.id })),
                  ]
                    .sort((a, b) => a.start.localeCompare(b.start))
                    .map((x) => (
                      <button
                        key={x.key}
                        type="button"
                        onClick={() => openEditor({ collection: x.kind === "event" ? "events" : "tasks", id: x.id })}
                        className={clsx("flex items-center gap-2 rounded-md border-l-[3px] px-2 py-1.5 text-left text-[12.5px] hover:bg-hover", x.kind === "event" ? "border-accent" : "border-ok")}
                      >
                        <span className="w-20 shrink-0 tabular text-muted">{x.start ? `${x.start}–${x.end}` : "Tutto il giorno"}</span>
                        <span className="truncate">{x.title}</span>
                      </button>
                    ))}
                </div>
              )}
            </Card>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => navigate({ page: "inbox" })} className="rounded-lg border border-line bg-panel p-3 text-left hover:bg-hover">
                <Inbox size={15} className="text-muted" />
                <div className="mt-1 text-[20px] font-semibold tabular">{inboxCount}</div>
                <div className="text-[11.5px] text-muted">da smistare</div>
              </button>
              <button type="button" onClick={() => navigate({ page: "waiting" })} className="rounded-lg border border-line bg-panel p-3 text-left hover:bg-hover">
                <Hourglass size={15} className={d.followUps.length ? "text-danger" : "text-muted"} />
                <div className="mt-1 text-[20px] font-semibold tabular">{d.waiting.length}</div>
                <div className="text-[11.5px] text-muted">{d.followUps.length ? `in attesa · ${d.followUps.length} da sollecitare` : "in attesa"}</div>
              </button>
              <button type="button" onClick={() => navigate({ page: "tasks" })} className="rounded-lg border border-line bg-panel p-3 text-left hover:bg-hover">
                <Timer size={15} className="text-muted" />
                <div className="mt-1 text-[20px] font-semibold tabular">{d.noDate.length}</div>
                <div className="text-[11.5px] text-muted">senza data{d.forgotten.length ? ` · ${d.forgotten.length} ferme da ${settings.staleDays}+ gg` : ""}</div>
              </button>
              <div className="rounded-lg border border-line bg-panel p-3">
                <Bell size={15} className="text-muted" />
                <div className="mt-1 text-[20px] font-semibold tabular">{d.remindersToday.length}</div>
                <div className="text-[11.5px] text-muted">promemoria oggi</div>
              </div>
            </div>

            {d.remindersToday.length > 0 && (
              <Card className="p-3">
                <div className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-muted">Promemoria importanti</div>
                {d.remindersToday.map((x, i) => (
                  <button key={i} type="button" onClick={() => openEditor({ collection: "tasks", id: x.t.id })} className="flex w-full items-center gap-2 rounded px-1 py-1 text-left text-[12.5px] hover:bg-hover">
                    <Clock size={13} className="text-accent" />
                    <span className="w-11 tabular text-muted">{String(x.at!.getHours()).padStart(2, "0")}:{String(x.at!.getMinutes()).padStart(2, "0")}</span>
                    <span className="truncate">{x.t.title}</span>
                  </button>
                ))}
              </Card>
            )}

            {d.recentNotes.length > 0 && (
              <Card className="p-3">
                <div className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-muted">Note recenti</div>
                {d.recentNotes.map((n) => (
                  <button key={n.id} type="button" onClick={() => navigate({ page: "notes", id: n.id })} className="flex w-full items-center gap-2 rounded px-1 py-1 text-left text-[12.5px] hover:bg-hover">
                    <FileText size={13} className="text-muted" />
                    <span className="flex-1 truncate">{n.title || n.body.slice(0, 50) || "Nota senza titolo"}</span>
                    <span className="text-[11px] text-faint">{relativeDay(n.updatedAt.slice(0, 10), today)}</span>
                  </button>
                ))}
              </Card>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

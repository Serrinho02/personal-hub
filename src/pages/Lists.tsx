import clsx from "clsx";
import { ArrowRight, CalendarPlus, CheckSquare, FileText, FolderInput, Hourglass, Inbox, ListTodo, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useParseContext } from "../components/hooks";
import { ParsedPreview, QuickAdd, taskFromParsed } from "../components/QuickAdd";
import { PageHeader } from "../components/Shell";
import { TaskRow } from "../components/TaskRow";
import { Button, Card, EmptyState, IconButton, Input, Menu, MenuItem, SectionTitle, Select } from "../components/ui";
import { addDaysISO, datePart, formatLong, formatWhen, hasTime, rangeDays, relativeDay, todayISO } from "../core/dates";
import { blankEvent } from "../core/model";
import { parseCapture } from "../core/parser";
import { norm } from "../core/search";
import { dayLoad, eventOccurrencesOn, followUpDue, isOpen, isOverdue, PRIORITY_LABEL } from "../core/selectors";
import type { InboxItem, Task } from "../core/types";
import { list, useEvents, useHub, useTasks } from "../store/hub";
import { useUi } from "../store/ui";

// ------------------------------------------------------------------ Inbox

export function InboxRow({ item }: { item: InboxItem }) {
  const ctx = useParseContext();
  const parsed = useMemo(() => parseCapture(item.text, { ...ctx, today: new Date() }), [item.text, ctx]);
  const addTask = useHub((s) => s.addTask);
  const addNote = useHub((s) => s.addNote);
  const remove = useHub((s) => s.remove);
  const projects = useHub((s) => s.projects);
  const openEditor = useUi((s) => s.openEditor);
  const navigate = useUi((s) => s.navigate);
  const setEventDraft = useUi((s) => s.setEventDraft);

  const toTask = async (extra: Partial<Task> = {}) => {
    const t = await addTask({ ...taskFromParsed(parsed), title: parsed.title || item.text, notes: parsed.title && parsed.title !== item.text ? `Catturato: ${item.text}` : "", ...extra });
    if (t) {
      await remove("inbox", item.id);
      openEditor({ collection: "tasks", id: t.id });
    }
  };
  const toNote = async () => {
    const firstLine = item.text.split("\n")[0];
    const n = await addNote({ title: firstLine.length <= 80 ? firstLine : "", body: item.text, projectId: parsed.projectId, tags: parsed.tags });
    if (n) {
      await remove("inbox", item.id);
      navigate({ page: "notes", id: n.id });
    }
  };
  const toEvent = () => {
    const date = parsed.date ?? todayISO();
    const start = `${date}T${parsed.time ?? "09:00"}`;
    const endH = String(Math.min(23, parseInt(start.slice(11, 13), 10) + 1)).padStart(2, "0");
    setEventDraft(blankEvent({ title: parsed.title || item.text, start, end: `${date}T${endH}${start.slice(13)}`, projectId: parsed.projectId, categoryId: parsed.categoryId, notes: "" }));
    remove("inbox", item.id);
  };

  return (
    <div className="group flex items-start gap-3 rounded-lg px-3 py-2.5 hover:bg-hover">
      <Inbox size={15} className="mt-0.5 shrink-0 text-faint" />
      <div className="min-w-0 flex-1">
        <div className="selectable whitespace-pre-wrap text-[13.5px]">{item.text}</div>
        <div className="mt-1 flex items-center gap-2">
          <span className="whitespace-nowrap text-[11px] text-faint">{formatWhen(item.createdAt.slice(0, 16))}</span>
          {(parsed.date || parsed.projectId || parsed.people.length > 0) && <ParsedPreview parsed={parsed} mode="task" />}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button size="sm" onClick={() => toTask()} title="Trasforma in attività">
          <CheckSquare size={13} /> Attività
        </Button>
        <Menu
          align="right"
          width={240}
          trigger={(open) => (
            <Button size="sm" variant="ghost" onClick={open}>
              Altro…
            </Button>
          )}
        >
          {(close) => (
            <>
              <MenuItem icon={<FileText size={14} />} onClick={() => (close(), toNote())}>
                Trasforma in nota
              </MenuItem>
              <MenuItem icon={<CalendarPlus size={14} />} onClick={() => (close(), toEvent())}>
                Trasforma in evento
              </MenuItem>
              <MenuItem icon={<Hourglass size={14} />} onClick={() => (close(), toTask({ status: "waiting", waiting: { who: parsed.people[0] ?? "", since: todayISO() } }))}>
                Attività in attesa di qualcuno
              </MenuItem>
              <div className="my-1 border-t border-line" />
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Attività nel progetto</div>
              {list(projects)
                .filter((p) => p.status === "active" || p.status === "planned")
                .map((p) => (
                  <MenuItem key={p.id} icon={<FolderInput size={14} />} onClick={() => (close(), toTask({ projectId: p.id, categoryId: p.categoryId }))}>
                    {p.name}
                  </MenuItem>
                ))}
            </>
          )}
        </Menu>
        <IconButton title="Elimina" className="hover:text-danger" onClick={() => remove("inbox", item.id, "Elemento")}>
          <Trash2 size={14} />
        </IconButton>
      </div>
    </div>
  );
}

export function InboxPage() {
  const inbox = useHub((s) => s.inbox);
  const items = useMemo(() => list(inbox).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [inbox]);
  return (
    <div className="h-full overflow-y-auto">
      <PageHeader title="Inbox" subtitle="Tutto ciò che catturi senza decidere subito dove va. Smistalo quando hai un momento." icon={<Inbox size={22} />} />
      <div className="px-8 pb-10">
        <QuickAdd mode="inbox" className="mb-5" placeholder="Annota qualsiasi cosa: idee, numeri, cose da ricordare…" />
        <Card className="p-1">
          {items.length === 0 ? <EmptyState icon={<Inbox size={24} />} title="Inbox vuota" text="Ottimo lavoro. Usa Ctrl+Alt+Spazio da qualsiasi programma per catturare al volo." /> : items.map((i) => <InboxRow key={i.id} item={i} />)}
        </Card>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Tutte le attività

type GroupBy = "none" | "project" | "category" | "due" | "priority";

export function TasksPage() {
  const tasks = useTasks();
  const projects = useHub((s) => s.projects);
  const categories = useHub((s) => s.settings.categories);
  const [status, setStatus] = useState<"open" | "done" | "all">("open");
  const [projectId, setProjectId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [priority, setPriority] = useState("");
  const [when, setWhen] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tag, setTag] = useState("");
  const [text, setText] = useState("");
  const [groupBy, setGroupBy] = useState<GroupBy>("due");
  const now = new Date();
  const today = todayISO(now);
  const allTags = useMemo(() => [...new Set(tasks.flatMap((t) => t.tags))].sort(), [tasks]);

  const filtered = useMemo(() => {
    const terms = norm(text).split(/\s+/).filter(Boolean);
    return tasks
      .filter((t) => (terms.length ? true : !t.parentId))
      .filter((t) => (status === "open" ? isOpen(t) : status === "done" ? !isOpen(t) : true))
      .filter((t) => !projectId || (projectId === "-" ? !t.projectId : t.projectId === projectId))
      .filter((t) => !categoryId || (categoryId === "-" ? !t.categoryId : t.categoryId === categoryId))
      .filter((t) => priority === "" || t.priority === Number(priority))
      .filter((t) => !tag || t.tags.includes(tag))
      .filter((t) => {
        const d = t.due ? datePart(t.due) : undefined;
        switch (when) {
          case "overdue":
            return isOverdue(t, now);
          case "today":
            return d === today;
          case "week":
            return !!d && d >= today && d <= addDaysISO(today, 7);
          case "nodate":
            return !d;
          case "range":
            return !!d && (!from || d >= from) && (!to || d <= to);
          default:
            return true;
        }
      })
      .filter((t) => {
        if (!terms.length) return true;
        const hay = norm([t.title, t.notes, t.tags.join(" "), t.people.join(" ")].join(" "));
        return terms.every((x) => hay.includes(x));
      })
      .sort((a, b) => {
        if (status !== "open") return (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt);
        return (a.due ?? "9999").localeCompare(b.due ?? "9999") || b.priority - a.priority || a.order - b.order;
      });
  }, [tasks, status, projectId, categoryId, priority, tag, when, from, to, text, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const map = new Map<string, Task[]>();
    const keyOf = (t: Task): string => {
      switch (groupBy) {
        case "project":
          return t.projectId ? projects[t.projectId]?.name ?? "Progetto eliminato" : "Senza progetto";
        case "category":
          return categories.find((c) => c.id === t.categoryId)?.name ?? "Senza categoria";
        case "priority":
          return PRIORITY_LABEL[t.priority];
        case "due": {
          if (!isOpen(t)) return "Chiuse";
          if (!t.due) return "Senza data";
          if (isOverdue(t, now)) return "In ritardo";
          const d = datePart(t.due);
          if (d === today) return "Oggi";
          if (d <= addDaysISO(today, 7)) return "Prossimi 7 giorni";
          return "Più avanti";
        }
        default:
          return "";
      }
    };
    for (const t of filtered) {
      const k = keyOf(t);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(t);
    }
    const order = ["In ritardo", "Oggi", "Prossimi 7 giorni", "Più avanti", "Senza data", "Chiuse", "Urgente", "Alta", "Media", "Bassa", "Nessuna"];
    return [...map.entries()].sort((a, b) => {
      const ia = order.indexOf(a[0]);
      const ib = order.indexOf(b[0]);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      return a[0].localeCompare(b[0]);
    });
  }, [filtered, groupBy, projects, categories, today]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="h-full overflow-y-auto">
      <PageHeader title="Tutte le attività" subtitle={`${filtered.length} attività corrispondono ai filtri`} icon={<ListTodo size={22} />} />
      <div className="px-8 pb-10">
        <QuickAdd mode="task" className="mb-4" />
        <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl border border-line bg-panel p-3 md:grid-cols-4 xl:grid-cols-8">
          <Input placeholder="Filtra per testo" value={text} onChange={(e) => setText(e.target.value)} className="col-span-2" />
          <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="open">Da completare</option>
            <option value="done">Completate/annullate</option>
            <option value="all">Tutte</option>
          </Select>
          <Select value={when} onChange={(e) => setWhen(e.target.value)}>
            <option value="">Qualsiasi scadenza</option>
            <option value="overdue">In ritardo</option>
            <option value="today">Oggi</option>
            <option value="week">Prossimi 7 giorni</option>
            <option value="nodate">Senza data</option>
            <option value="range">Intervallo…</option>
          </Select>
          <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Tutti i progetti</option>
            <option value="-">Senza progetto</option>
            {list(projects).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Tutte le categorie</option>
            <option value="-">Senza categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">Ogni priorità</option>
            {PRIORITY_LABEL.map((l, i) => (
              <option key={l} value={i}>
                {l}
              </option>
            ))}
          </Select>
          <Select value={tag} onChange={(e) => setTag(e.target.value)}>
            <option value="">Tutti i tag</option>
            {allTags.map((t) => (
              <option key={t} value={t}>
                #{t}
              </option>
            ))}
          </Select>
          {when === "range" && (
            <>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} title="Dal" />
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} title="Al" />
            </>
          )}
          <Select value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
            <option value="due">Raggruppa: scadenza</option>
            <option value="project">Raggruppa: progetto</option>
            <option value="category">Raggruppa: categoria</option>
            <option value="priority">Raggruppa: priorità</option>
            <option value="none">Nessun raggruppamento</option>
          </Select>
        </div>
        {filtered.length === 0 ? (
          <Card>
            <EmptyState title="Nessuna attività" text="Modifica i filtri o aggiungine una nuova." />
          </Card>
        ) : (
          <div className="flex flex-col gap-5">
            {groups.map(([k, items]) => (
              <section key={k}>
                {k && (
                  <SectionTitle count={items.length} tone={k === "In ritardo" ? "danger" : undefined}>
                    {k}
                  </SectionTitle>
                )}
                <Card className="p-1">
                  {items.map((t) => (
                    <TaskRow key={t.id} task={t} now={now} showProject={groupBy !== "project"} />
                  ))}
                </Card>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Prossimi 7 giorni

export function UpcomingPage() {
  const tasks = useTasks();
  const events = useEvents();
  const settings = useHub((s) => s.settings);
  const snooze = useHub((s) => s.snoozeTask);
  const openEditor = useUi((s) => s.openEditor);
  const [over, setOver] = useState<string | null>(null);
  const now = new Date();
  const today = todayISO(now);
  const days = rangeDays(today, 8);
  const overdue = tasks.filter((t) => isOverdue(t, now));
  return (
    <div className="h-full overflow-y-auto">
      <PageHeader title="Prossimi 7 giorni" subtitle="Trascina un'attività su un giorno per riprogrammarla." />
      <div className="flex flex-col gap-5 px-8 pb-10">
        {overdue.length > 0 && (
          <section>
            <SectionTitle tone="danger" count={overdue.length}>
              In ritardo
            </SectionTitle>
            <Card className="p-1">
              {overdue.map((t) => (
                <TaskRow key={t.id} task={t} now={now} />
              ))}
            </Card>
          </section>
        )}
        {days.map((d) => {
          const items = tasks.filter((t) => isOpen(t) && ((t.due && datePart(t.due) === d && !isOverdue(t, now)) || (t.plannedStart && datePart(t.plannedStart) === d && !(t.due && datePart(t.due) === d))));
          const load = dayLoad(tasks, events, settings, d);
          return (
            <section
              key={d}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes("text/task-id")) {
                  e.preventDefault();
                  setOver(d);
                }
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                const id = e.dataTransfer.getData("text/task-id");
                setOver(null);
                const t = useHub.getState().tasks[id];
                if (t) snooze(id, t.due && hasTime(t.due) ? d + t.due.slice(10) : d);
              }}
              className={clsx("rounded-xl transition-colors", over === d && "bg-accent-soft ring-2 ring-accent/40")}
            >
              <SectionTitle
                count={items.length}
                tone={load.overloaded ? "danger" : undefined}
                action={
                  <span className={clsx("text-[11.5px] tabular", load.overloaded ? "text-danger" : "text-faint")}>
                    {Math.round(((load.eventsMin + load.tasksMin) / 60) * 10) / 10} h / {Math.round((load.capacity / 60) * 10) / 10} h{load.overloaded && " · sovraccarico"}
                  </span>
                }
              >
                <span className="capitalize">{d === today ? "Oggi" : relativeDay(d, today)}</span>
                <span className="ml-2 font-normal normal-case text-faint">{formatLong(d)}</span>
              </SectionTitle>
              <Card className="p-1">
                <EventsOfDay date={d} onOpen={(id) => openEditor({ collection: "events", id })} />
                {items.map((t) => (
                  <TaskRow key={t.id} task={t} now={now} />
                ))}
                <QuickAdd mode="task" defaults={{ due: d }} className="m-1 border-dashed" placeholder={`Aggiungi per ${d === today ? "oggi" : relativeDay(d, today).toLowerCase()}…`} />
              </Card>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function EventsOfDay({ date, onOpen }: { date: string; onOpen: (id: string) => void }) {
  const events = useEvents();
  const occ = useMemo(() => eventOccurrencesOn(events, date), [events, date]);
  if (!occ.length) return null;
  return (
    <div className="flex flex-col gap-0.5 px-2 py-1">
      {occ.map((o) => (
        <button key={o.event.id + o.start} type="button" onClick={() => onOpen(o.event.id)} className="flex items-center gap-2 rounded-md border-l-[3px] border-accent px-2 py-1 text-left text-[12.5px] hover:bg-hover">
          <span className="w-24 tabular text-muted">{o.event.allDay ? "Tutto il giorno" : `${o.start.slice(11, 16)}–${o.end.slice(11, 16)}`}</span>
          <span>{o.event.title}</span>
        </button>
      ))}
    </div>
  );
}


// ------------------------------------------------------------------ In attesa

export function WaitingPage() {
  const tasks = useTasks();
  const today = todayISO();
  const waiting = useMemo(() => tasks.filter((t) => isOpen(t) && t.status === "waiting"), [tasks]);
  const byPerson = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of waiting) {
      const k = t.waiting?.who?.trim() || "Senza persona indicata";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(t);
    }
    return [...m.entries()].sort((a, b) => Number(b[1].some((t) => followUpDue(t, today))) - Number(a[1].some((t) => followUpDue(t, today))) || a[0].localeCompare(b[0]));
  }, [waiting, today]);
  return (
    <div className="h-full overflow-y-auto">
      <PageHeader title="In attesa" subtitle="Cose che dipendono da altri. Imposta una data di sollecito: alla data torneranno nel Focus." icon={<Hourglass size={22} />} />
      <div className="flex flex-col gap-5 px-8 pb-10">
        {byPerson.length === 0 && (
          <Card>
            <EmptyState icon={<Hourglass size={22} />} title="Niente in attesa" text="Imposta lo stato «In attesa» su un'attività per tracciare risposte e interventi esterni." />
          </Card>
        )}
        {byPerson.map(([who, items]) => (
          <section key={who}>
            <SectionTitle count={items.length} tone={items.some((t) => followUpDue(t, today)) ? "danger" : undefined}>
              {who}
            </SectionTitle>
            <Card className="p-1">
              {items.map((t) => (
                <div key={t.id} className="flex items-center">
                  <div className="flex-1">
                    <TaskRow task={t} />
                  </div>
                  <span className="pr-3 text-[11.5px] text-faint">
                    dal {t.waiting?.since ? relativeDay(t.waiting.since, today).toLowerCase() : "—"} <ArrowRight size={11} className="inline" />
                  </span>
                </div>
              ))}
            </Card>
          </section>
        ))}
      </div>
    </div>
  );
}

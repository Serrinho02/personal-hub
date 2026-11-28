import clsx from "clsx";
import { Bell, Copy, ExternalLink, FileText, Link2, ListTree, Paperclip, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { addMinutesDT, datePart, formatWhen, nowLocal, timePart, toLocalDT, todayISO } from "../core/dates";
import { newId } from "../core/ids";
import { blankTask } from "../core/model";
import { reminderTime } from "../core/schedule";
import { PRIORITY_LABEL, STATUS_LABEL } from "../core/selectors";
import type { Reminder, Task } from "../core/types";
import { asHubError, backend } from "../lib/backend";
import { list, useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { RecurrenceEditor } from "./RecurrenceEditor";
import { TaskRow } from "./TaskRow";
import { Button, Field, IconButton, Input, Menu, MenuItem, PRIORITY_COLORS, Select, TaskCheck, Textarea } from "./ui";

/** Campo testo che salva all'uscita (o con Invio se monoriga). */
function BlurInput({ value, onSave, className, placeholder, multiline, rows }: { value: string; onSave: (v: string) => void; className?: string; placeholder?: string; multiline?: boolean; rows?: number }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v !== value && onSave(v);
  if (multiline) return <Textarea value={v} rows={rows ?? 4} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} className={className} />;
  return (
    <Input
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      className={className}
    />
  );
}

/** Data + ora opzionale per un campo "YYYY-MM-DD[THH:mm]". */
export function DateTimeInput({ value, onChange, allowTime = true }: { value?: string; onChange: (v?: string) => void; allowTime?: boolean }) {
  const d = value ? datePart(value) : "";
  const t = timePart(value) ?? "";
  return (
    <div className="flex gap-1.5">
      <Input type="date" value={d} onChange={(e) => onChange(e.target.value ? (t ? `${e.target.value}T${t}` : e.target.value) : undefined)} />
      {allowTime && (
        <Input type="time" value={t} disabled={!d} onChange={(e) => onChange(d ? (e.target.value ? `${d}T${e.target.value}` : d) : undefined)} className="w-28" />
      )}
      {value && (
        <IconButton title="Rimuovi" onClick={() => onChange(undefined)} className="h-8 w-8 shrink-0">
          <X size={14} />
        </IconButton>
      )}
    </div>
  );
}

const csv = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim().replace(/^[#@]/, ""))
    .filter(Boolean);

function ReminderList({ task, update }: { task: Task; update: (p: Partial<Task>) => void }) {
  const settings = useHub((s) => s.settings);
  const [custom, setCustom] = useState("");
  const add = (r: Omit<Reminder, "id">) => update({ reminders: [...task.reminders, { id: newId().slice(-8), ...r }] });
  const label = (r: Reminder) => {
    if (r.at) return formatWhen(r.at);
    const o = r.offsetMin ?? 0;
    const rel = o === 0 ? "Alla scadenza" : o < 60 ? `${o} min prima` : o < 1440 ? `${o / 60} ${o === 60 ? "ora" : "ore"} prima` : `${o / 1440} ${o === 1440 ? "giorno" : "giorni"} prima`;
    const at = reminderTime(task, r, settings);
    return at ? `${rel} · ${formatWhen(toLocalDT(at))}` : `${rel} (serve una scadenza)`;
  };
  return (
    <div className="flex flex-col gap-1">
      {task.reminders.map((r) => (
        <div key={r.id} className="flex items-center gap-2 rounded-md bg-panel-2 px-2 py-1 text-[12.5px]">
          <Bell size={13} className={r.firedAt ? "text-faint" : "text-accent"} />
          <span className={clsx("flex-1", r.firedAt && "text-faint line-through")}>{label(r)}</span>
          <IconButton title="Rimuovi promemoria" onClick={() => update({ reminders: task.reminders.filter((x) => x.id !== r.id) })}>
            <X size={13} />
          </IconButton>
        </div>
      ))}
      <Menu
        width={260}
        trigger={(open) => (
          <Button size="sm" variant="ghost" onClick={open} className="self-start">
            <Plus size={13} /> Aggiungi promemoria
          </Button>
        )}
      >
        {(close) => (
          <div>
            {[
              [0, "Alla scadenza"],
              [15, "15 minuti prima"],
              [60, "1 ora prima"],
              [1440, "1 giorno prima"],
              [2880, "2 giorni prima"],
            ].map(([m, l]) => (
              <MenuItem
                key={m}
                onClick={() => {
                  if (!task.due) toast("warning", "Imposta prima una scadenza, oppure usa un orario specifico");
                  else add({ offsetMin: m as number });
                  close();
                }}
              >
                {l}
              </MenuItem>
            ))}
            <div className="flex gap-1 border-t border-line p-1 pt-2">
              <Input type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} className="h-7" />
              <Button
                size="sm"
                variant="primary"
                disabled={!custom}
                onClick={() => {
                  add({ at: custom.slice(0, 16) });
                  setCustom("");
                  close();
                }}
              >
                Ok
              </Button>
            </div>
          </div>
        )}
      </Menu>
    </div>
  );
}

function Checklist({ task, update }: { task: Task; update: (p: Partial<Task>) => void }) {
  const [text, setText] = useState("");
  const add = () => {
    if (!text.trim()) return;
    update({ checklist: [...task.checklist, { id: newId().slice(-8), text: text.trim(), done: false }] });
    setText("");
  };
  return (
    <div className="flex flex-col gap-0.5">
      {task.checklist.map((c) => (
        <div key={c.id} className="group flex items-center gap-2 rounded px-1 py-0.5 hover:bg-hover">
          <input
            type="checkbox"
            checked={c.done}
            onChange={() => update({ checklist: task.checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)) })}
            className="h-3.5 w-3.5 accent-[var(--accent)]"
          />
          <input
            defaultValue={c.text}
            onBlur={(e) => e.target.value !== c.text && update({ checklist: task.checklist.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)) })}
            className={clsx("flex-1 bg-transparent text-[13px] outline-none", c.done && "text-faint line-through")}
          />
          <IconButton title="Rimuovi voce" className="opacity-0 group-hover:opacity-100" onClick={() => update({ checklist: task.checklist.filter((x) => x.id !== c.id) })}>
            <X size={13} />
          </IconButton>
        </div>
      ))}
      <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} onBlur={add} placeholder="+ Aggiungi voce" className="h-7 border-dashed" />
    </div>
  );
}

function Subtasks({ task }: { task: Task }) {
  const tasks = useHub((s) => s.tasks);
  const addTask = useHub((s) => s.addTask);
  const children = useMemo(() => list(tasks).filter((t) => t.parentId === task.id).sort((a, b) => a.order - b.order), [tasks, task.id]);
  const [text, setText] = useState("");
  const add = async () => {
    if (!text.trim()) return;
    await addTask({ title: text.trim(), parentId: task.id, projectId: task.projectId, categoryId: task.categoryId, milestoneId: task.milestoneId });
    setText("");
  };
  return (
    <div className="flex flex-col">
      {children.map((c) => (
        <TaskRow key={c.id} task={c} compact showProject={false} draggable={false} />
      ))}
      <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="+ Aggiungi sotto-attività" className="mt-1 h-7 border-dashed" />
    </div>
  );
}

function Attachments({ task, update }: { task: Task; update: (p: Partial<Task>) => void }) {
  const [url, setUrl] = useState("");
  const addLink = () => {
    const u = url.trim();
    if (!u) return;
    const full = /^[a-z]+:/i.test(u) ? u : `https://${u}`;
    let name = full;
    try {
      name = new URL(full).hostname + new URL(full).pathname.replace(/\/$/, "");
    } catch {
      /* resta l'url */
    }
    update({ attachments: [...task.attachments, { id: newId().slice(-8), kind: "link", name, target: full }] });
    setUrl("");
  };
  const addFile = async () => {
    try {
      const res = await backend().addAttachment(task.id);
      if (res) update({ attachments: [...task.attachments, { id: newId().slice(-8), kind: "file", name: res.name, target: res.path }] });
    } catch (e) {
      toast("error", asHubError(e).message);
    }
  };
  const open = async (a: Task["attachments"][number]) => {
    try {
      if (a.kind === "link") await backend().openUrl(a.target);
      else await backend().openAttachment(a.target);
    } catch (e) {
      toast("error", asHubError(e).message);
    }
  };
  return (
    <div className="flex flex-col gap-1">
      {task.attachments.map((a) => (
        <div key={a.id} className="group flex items-center gap-2 rounded-md bg-panel-2 px-2 py-1 text-[12.5px]">
          {a.kind === "link" ? <Link2 size={13} className="text-muted" /> : <FileText size={13} className="text-muted" />}
          <button type="button" className="flex-1 truncate text-left hover:underline" onClick={() => open(a)} title={a.target}>
            {a.name}
          </button>
          <ExternalLink size={12} className="text-faint" />
          <IconButton
            title="Rimuovi allegato"
            onClick={async () => {
              if (a.kind === "file") await backend().removeAttachment(a.target).catch(() => {});
              update({ attachments: task.attachments.filter((x) => x.id !== a.id) });
            }}
          >
            <X size={13} />
          </IconButton>
        </div>
      ))}
      <div className="flex gap-1">
        <Input value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addLink()} placeholder="Incolla un link" className="h-7" />
        <Button size="sm" onClick={addLink} disabled={!url.trim()}>
          <Link2 size={13} />
        </Button>
        {backend().isDesktop && (
          <Button size="sm" onClick={addFile} title="Allega un file (copiato nella cartella dati)">
            <Paperclip size={13} /> File
          </Button>
        )}
      </div>
    </div>
  );
}

export function TaskEditor({ id }: { id: string }) {
  const task = useHub((s) => s.tasks[id]);
  const projects = useHub((s) => s.projects);
  const settings = useHub((s) => s.settings);
  const parent = useHub((s) => (task?.parentId ? s.tasks[task.parentId] : undefined));
  const updateTask = useHub((s) => s.updateTask);
  const complete = useHub((s) => s.completeTask);
  const reopen = useHub((s) => s.reopenTask);
  const deleteTask = useHub((s) => s.deleteTask);
  const addTask = useHub((s) => s.addTask);
  const addNote = useHub((s) => s.addNote);
  const openEditor = useUi((s) => s.openEditor);
  if (!task) return <div className="p-6 text-muted">Attività non trovata (forse eliminata).</div>;
  const update = (p: Partial<Task>) => updateTask(task.id, p);
  const done = task.status === "done" || task.status === "cancelled";
  const project = task.projectId ? projects[task.projectId] : undefined;
  const activeProjects = list(projects).filter((p) => p.status !== "archived" || p.id === task.projectId);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start gap-3 border-b border-line px-5 pb-4 pt-5">
        <div className="pt-1.5">
          <TaskCheck done={done} priority={task.priority} onToggle={() => (done ? reopen(task.id) : complete(task.id))} size={20} />
        </div>
        <BlurInput value={task.title} onSave={(title) => title.trim() && update({ title: title.trim() })} className="h-auto border-transparent bg-transparent px-1 py-1 text-[17px] font-semibold focus:bg-panel" />
        <IconButton title="Chiudi (Esc)" onClick={() => openEditor(null)}>
          <X size={16} />
        </IconButton>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {parent && (
          <button type="button" className="mb-3 flex items-center gap-1.5 text-[12px] text-muted hover:text-text" onClick={() => openEditor({ collection: "tasks", id: parent.id })}>
            <ListTree size={13} /> Sotto-attività di «{parent.title}»
          </button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Stato">
            <Select
              value={task.status}
              onChange={(e) => {
                const status = e.target.value as Task["status"];
                if (status === "done") complete(task.id);
                else
                  update({
                    status,
                    completedAt: status === "cancelled" ? nowLocal() : undefined,
                    waiting: status === "waiting" ? task.waiting ?? { who: "", since: todayISO() } : task.waiting,
                  });
              }}
            >
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priorità">
            <div className="flex h-8 overflow-hidden rounded-md border border-line">
              {PRIORITY_LABEL.map((l, i) => (
                <button
                  key={l}
                  type="button"
                  title={l}
                  aria-label={`Priorità ${l.toLowerCase()}`}
                  aria-pressed={task.priority === i}
                  onClick={() => update({ priority: i as Task["priority"] })}
                  className={clsx("flex-1 text-[11.5px] font-medium transition-colors", task.priority === i ? "text-white" : "text-muted hover:bg-hover")}
                  style={task.priority === i ? { background: i === 0 ? "var(--muted)" : PRIORITY_COLORS[i] } : undefined}
                >
                  {i === 0 ? "–" : l.slice(0, 3)}
                </button>
              ))}
            </div>
          </Field>
          {task.status === "waiting" && (
            <>
              <Field label="In attesa di">
                <BlurInput value={task.waiting?.who ?? ""} placeholder="Persona o ente" onSave={(who) => update({ waiting: { since: task.waiting?.since ?? todayISO(), followUp: task.waiting?.followUp, who } })} />
              </Field>
              <Field label="Sollecito il">
                <Input type="date" value={task.waiting?.followUp ?? ""} onChange={(e) => update({ waiting: { who: task.waiting?.who ?? "", since: task.waiting?.since ?? todayISO(), followUp: e.target.value || undefined } })} />
              </Field>
            </>
          )}
          <Field label="Scadenza" className="col-span-2">
            <DateTimeInput value={task.due} onChange={(due) => update({ due })} />
          </Field>
          <Field label="Fascia pianificata (time blocking)" className="col-span-2">
            <div className="flex gap-1.5">
              <Input
                type="datetime-local"
                value={task.plannedStart ?? ""}
                onChange={(e) => {
                  const v = e.target.value.slice(0, 16);
                  if (!v) return update({ plannedStart: undefined, plannedEnd: undefined });
                  const dur = task.estimate ?? 60;
                  const keep = task.plannedEnd && task.plannedEnd > v && task.plannedEnd.slice(0, 10) === v.slice(0, 10);
                  update({ plannedStart: v, plannedEnd: keep ? task.plannedEnd : addMinutesDT(v, dur) });
                }}
              />
              <Input type="time" value={task.plannedEnd?.slice(11) ?? ""} disabled={!task.plannedStart} onChange={(e) => task.plannedStart && update({ plannedEnd: `${task.plannedStart.slice(0, 10)}T${e.target.value}` })} className="w-28" />
              {task.plannedStart && (
                <IconButton title="Rimuovi fascia" className="h-8 w-8" onClick={() => update({ plannedStart: undefined, plannedEnd: undefined })}>
                  <X size={14} />
                </IconButton>
              )}
            </div>
          </Field>
          <Field label="Inizio">
            <Input type="date" value={task.start ?? ""} onChange={(e) => update({ start: e.target.value || undefined })} />
          </Field>
          <Field label="Stima (minuti)">
            <Input type="number" min={5} step={5} value={task.estimate ?? ""} placeholder="es. 45" onChange={(e) => update({ estimate: e.target.value ? Math.max(5, parseInt(e.target.value, 10)) : undefined })} />
          </Field>
          <Field label="Progetto">
            <Select value={task.projectId ?? ""} onChange={(e) => update({ projectId: e.target.value || undefined, milestoneId: undefined, categoryId: e.target.value ? projects[e.target.value]?.categoryId ?? task.categoryId : task.categoryId })}>
              <option value="">Nessuno</option>
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Categoria">
            <Select value={task.categoryId ?? ""} onChange={(e) => update({ categoryId: e.target.value || undefined })}>
              <option value="">Nessuna</option>
              {settings.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          {project && project.milestones.length > 0 && (
            <Field label="Milestone" className="col-span-2">
              <Select value={task.milestoneId ?? ""} onChange={(e) => update({ milestoneId: e.target.value || undefined })}>
                <option value="">Nessuna</option>
                {project.milestones.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                    {m.date ? ` · ${m.date.split("-").reverse().join("/")}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Ripetizione" className="col-span-2">
            <RecurrenceEditor value={task.recurrence} onChange={(recurrence) => update({ recurrence })} />
            {task.recurrence && !task.due && <span className="text-[11px] text-warn">Imposta una scadenza: la ripetizione parte da quella data.</span>}
          </Field>
          <Field label="Persone" hint="Separate da virgola">
            <BlurInput value={task.people.join(", ")} onSave={(v) => update({ people: csv(v) })} placeholder="Pietro, Marco" />
          </Field>
          <Field label="Tag" hint="Separati da virgola">
            <BlurInput value={task.tags.join(", ")} onSave={(v) => update({ tags: csv(v) })} placeholder="fisco, casa" />
          </Field>
        </div>

        <div className="mt-5 flex flex-col gap-4">
          <Field label="Promemoria">
            <ReminderList task={task} update={update} />
          </Field>
          <Field label="Checklist">
            <Checklist task={task} update={update} />
          </Field>
          {!task.parentId && (
            <Field label="Sotto-attività">
              <Subtasks task={task} />
            </Field>
          )}
          <Field label="Note">
            <BlurInput multiline rows={5} value={task.notes} onSave={(notes) => update({ notes })} placeholder="Dettagli, riferimenti, decisioni…" />
          </Field>
          <Field label="Allegati e riferimenti">
            <Attachments task={task} update={update} />
          </Field>
        </div>
      </div>
      <div className="flex items-center gap-2 border-t border-line px-5 py-3 text-[11px] text-faint">
        <span className="flex-1">
          Creata {formatWhen(task.createdAt.slice(0, 16))} · modificata {formatWhen(task.updatedAt.slice(0, 16))}
          {task.snoozeCount > 0 && ` · rinviata ${task.snoozeCount} volte`}
          {task.completedAt && ` · chiusa ${formatWhen(task.completedAt.slice(0, 16))}`}
        </span>
        <IconButton
          title="Crea una nota collegata"
          onClick={async () => {
            const n = await addNote({ title: task.title, body: task.notes, projectId: task.projectId, taskIds: [task.id], tags: task.tags });
            if (n) {
              useUi.getState().navigate({ page: "notes", id: n.id });
              openEditor(null);
            }
          }}
        >
          <FileText size={15} />
        </IconButton>
        <IconButton
          title="Duplica"
          onClick={async () => {
            const copy = await addTask({ ...blankTask(), ...task, id: undefined as unknown as string, title: `${task.title} (copia)`, createdAt: nowLocal(), status: "todo", completedAt: undefined, snoozeCount: 0, reminders: task.reminders.map((r) => ({ ...r, firedAt: undefined })) });
            if (copy) openEditor({ collection: "tasks", id: copy.id });
          }}
        >
          <Copy size={15} />
        </IconButton>
        <IconButton
          title="Elimina"
          className="hover:text-danger"
          onClick={() => {
            openEditor(null);
            deleteTask(task.id);
          }}
        >
          <Trash2 size={15} />
        </IconButton>
      </div>
    </div>
  );
}

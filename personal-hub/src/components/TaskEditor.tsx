import { projectOptions } from "../core/projectTree";
import clsx from "clsx";
import { Bell, Copy, FileText, Plus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { filesFrom } from "../lib/files";
import { AttachmentsPanel, attachFiles } from "./Attachments";
import { addDaysISO, datePart, formatWhen, nowLocal, timePart, toLocalDT, todayISO } from "../core/dates";
import { newId } from "../core/ids";
import { blankTask } from "../core/model";
import { reminderTime } from "../core/schedule";
import { PRIORITY_LABEL } from "../core/selectors";
import type { Reminder, Task } from "../core/types";
import { useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { RecurrenceEditor } from "./RecurrenceEditor";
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

function nextMondayISO(today: string): string {
  const d = new Date(`${today}T12:00:00`).getDay();
  return addDaysISO(today, ((8 - d) % 7) || 7);
}

export function TaskEditor({ id }: { id: string }) {
  const task = useHub((s) => s.tasks[id]);
  const projects = useHub((s) => s.projects);
  const updateTask = useHub((s) => s.updateTask);
  const complete = useHub((s) => s.completeTask);
  const reopen = useHub((s) => s.reopenTask);
  const deleteTask = useHub((s) => s.deleteTask);
  const addTask = useHub((s) => s.addTask);
  const addNote = useHub((s) => s.addNote);
  const openEditor = useUi((s) => s.openEditor);
  const [dropping, setDropping] = useState(false);
  if (!task) return <div className="p-6 text-muted">Attività non trovata (forse eliminata).</div>;
  const update = (p: Partial<Task>) => updateTask(task.id, p);
  const done = task.status === "done" || task.status === "cancelled";
  const activeProjects = projectOptions(projects, (p) => p.status !== "archived" || p.id === task.projectId);
  const today = todayISO();
  const time = task.due && task.due.length > 10 ? task.due.slice(10) : "";
  const quick: [string, string][] = [
    ["Oggi", today],
    ["Domani", addDaysISO(today, 1)],
    ["Lunedì", nextMondayISO(today)],
    ["Tra una settimana", addDaysISO(today, 7)],
  ];

  // incolla o trascina file in qualsiasi punto del pannello: diventano allegati
  const takeFiles = (list: File[]) => attachFiles(task.id, list, useHub.getState().tasks[task.id]?.attachments ?? task.attachments, (attachments) => update({ attachments }));
  return (
    <div
      className="relative flex h-full flex-col"
      onPaste={(e) => {
        const list = filesFrom(e.clipboardData);
        if (list.length) {
          e.preventDefault();
          takeFiles(list);
        }
      }}
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes("Files")) {
          e.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDropping(false)}
      onDrop={(e) => {
        const list = filesFrom(e.dataTransfer);
        setDropping(false);
        if (list.length) {
          e.preventDefault();
          takeFiles(list);
        }
      }}
    >
      {dropping && <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-accent-soft/80 text-[14px] font-medium text-accent">Rilascia per allegare</div>}
      <div className="flex items-start gap-3 px-6 pb-4 pt-6">
        <div className="pt-2">
          <TaskCheck done={done} priority={task.priority} onToggle={() => (done ? reopen(task.id) : complete(task.id))} size={22} />
        </div>
        <BlurInput value={task.title} onSave={(title) => title.trim() && update({ title: title.trim() })} className="h-auto border-transparent bg-transparent px-1 py-1 text-[19px] font-semibold leading-snug focus:bg-panel-2" />
        <IconButton title="Chiudi (Esc)" onClick={() => openEditor(null)}>
          <X size={17} />
        </IconButton>
      </div>
      <div className="flex-1 overflow-y-auto px-6 pb-6">
        <div className="flex flex-col gap-5">
          <Field label="Scadenza">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {quick.map(([label, d]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => update({ due: d + time })}
                  className={clsx("h-7 rounded-full border px-3 text-[12px] font-medium transition-colors", task.due && datePart(task.due) === d ? "border-transparent bg-accent text-white" : "border-line text-muted hover:text-text")}
                >
                  {label}
                </button>
              ))}
              {task.due && (
                <button type="button" onClick={() => update({ due: undefined })} className="h-7 rounded-full px-2 text-[12px] text-faint hover:text-danger">
                  Nessuna
                </button>
              )}
            </div>
            <DateTimeInput value={task.due} onChange={(due) => update({ due })} />
          </Field>
          <Field label="Priorità">
            <div className="grid grid-cols-5 gap-1.5">
              {PRIORITY_LABEL.map((l, i) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={task.priority === i}
                  onClick={() => update({ priority: i as Task["priority"] })}
                  className={clsx("flex h-8 items-center justify-center gap-1 rounded-lg border text-[12px] font-medium transition-colors", task.priority === i ? "border-transparent text-white" : "border-line text-muted hover:text-text")}
                  style={task.priority === i ? { background: i === 0 ? "var(--muted)" : PRIORITY_COLORS[i] } : undefined}
                >
                  {l}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Progetto">
            <Select value={task.projectId ?? ""} onChange={(e) => update({ projectId: e.target.value || undefined, milestoneId: undefined })}>
              <option value="">Nessuno</option>
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Promemoria">
            <ReminderList task={task} update={update} />
          </Field>
          <Field label="Ripetizione">
            <RecurrenceEditor value={task.recurrence} onChange={(recurrence) => update({ recurrence })} />
            {task.recurrence && !task.due && <span className="text-[11px] text-warn">Imposta una scadenza: la ripetizione parte da quella data.</span>}
          </Field>
          <Field label="Checklist">
            <Checklist task={task} update={update} />
          </Field>
          <Field label="Note">
            <BlurInput multiline rows={6} value={task.notes} onSave={(notes) => update({ notes })} placeholder="Dettagli, riferimenti, link…" />
          </Field>
          <Field label="Allegati">
            <AttachmentsPanel ownerId={task.id} items={task.attachments} onChange={(attachments) => update({ attachments })} />
          </Field>
        </div>
      </div>
      <div className="flex items-center gap-2 border-t border-line px-6 py-3 text-[11px] text-faint">
        <span className="flex-1">
          Creata {formatWhen(task.createdAt.slice(0, 16))}
          {task.completedAt && ` · completata ${formatWhen(task.completedAt.slice(0, 16))}`}
        </span>
        <IconButton
          title="Crea un appunto collegato"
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

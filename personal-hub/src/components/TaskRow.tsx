import clsx from "clsx";
import { AlarmClock, AlignLeft, Bell, CalendarClock, CheckSquare, Flag, Paperclip, Pencil, Repeat, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { datePart, formatWhen, hasTime, relativeDay, todayISO } from "../core/dates";
import { describeRecurrence } from "../core/recurrence";
import { daysOverdue, isOverdue } from "../core/selectors";
import type { Task } from "../core/types";
import { useHub } from "../store/hub";
import { useUi } from "../store/ui";
import { SnoozeMenu } from "./SnoozeMenu";
import { IconButton, PRIORITY_COLORS, TaskCheck } from "./ui";

function Chip({ children, color, title }: { children: React.ReactNode; color?: string; title?: string }) {
  return (
    <span title={title} className="inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-[11.5px] font-medium" style={color ? { color, background: `color-mix(in srgb, ${color} 12%, transparent)` } : { color: "var(--muted)", background: "var(--panel-2)" }}>
      {children}
    </span>
  );
}

export function DueBadge({ task, now }: { task: Task; now?: Date }) {
  if (!task.due) return null;
  const n = now ?? new Date();
  const today = todayISO(n);
  const done = task.status === "done" || task.status === "cancelled";
  if (!done && isOverdue(task, n)) {
    const d = daysOverdue(task, n);
    return (
      <Chip color="var(--danger)" title={`Scadenza: ${formatWhen(task.due)}`}>
        <AlarmClock size={12} />
        {d === 0 ? `scaduta alle ${task.due.slice(11, 16)}` : d === 1 ? "ieri" : `${d} giorni fa`}
      </Chip>
    );
  }
  const isToday = datePart(task.due) === today;
  return (
    <Chip color={done ? undefined : isToday ? "var(--warn)" : undefined}>
      <CalendarClock size={12} />
      {relativeDay(datePart(task.due), today)}
      {hasTime(task.due) && ` ${task.due.slice(11, 16)}`}
    </Chip>
  );
}

export function TaskMeta({ task, showProject = true, now }: { task: Task; showProject?: boolean; now?: Date }) {
  const project = useHub((s) => (task.projectId ? s.projects[task.projectId] : undefined));
  const checklistDone = task.checklist.filter((c) => c.done).length;
  const hasAny = task.due || (showProject && project) || task.recurrence || task.checklist.length || task.notes.trim() || task.reminders.some((r) => !r.firedAt) || task.attachments.length;
  if (!hasAny) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <DueBadge task={task} now={now} />
      {showProject && project && (
        <Chip color={project.color}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: project.color }} />
          {project.name}
        </Chip>
      )}
      {task.recurrence && (
        <Chip title={describeRecurrence(task.recurrence)}>
          <Repeat size={11} />
        </Chip>
      )}
      {task.reminders.some((r) => !r.firedAt) && (
        <Chip title="Promemoria impostato">
          <Bell size={11} />
        </Chip>
      )}
      {task.checklist.length > 0 && (
        <Chip>
          <CheckSquare size={11} />
          {checklistDone}/{task.checklist.length}
        </Chip>
      )}
      {task.notes.trim() && (
        <Chip title={task.notes.slice(0, 200)}>
          <AlignLeft size={11} />
        </Chip>
      )}
      {task.attachments.length > 0 && (
        <Chip title={task.attachments.map((a) => a.name).join(", ")}>
          <Paperclip size={11} />
          {task.attachments.length}
        </Chip>
      )}
    </div>
  );
}

export function TaskRow({ task, showProject = true, now }: { task: Task; showProject?: boolean; compact?: boolean; draggable?: boolean; now?: Date; reasons?: string[] }) {
  const complete = useHub((s) => s.completeTask);
  const reopen = useHub((s) => s.reopenTask);
  const deleteTask = useHub((s) => s.deleteTask);
  const openEditor = useUi((s) => s.openEditor);
  const selected = useUi((s) => s.editor?.id === task.id);
  const updateTask = useHub((s) => s.updateTask);
  const [editing, setEditing] = useState(false);
  const clickTimer = useRef<number | undefined>(undefined);
  const done = task.status === "done" || task.status === "cancelled";
  return (
    <div
      role="button"
      tabIndex={0}
      data-task={task.id}
      onClick={(e) => {
        if (editing) return;
        // sul titolo aspetta un attimo: un doppio clic serve a rinominare
        if ((e.target as HTMLElement).dataset.title) {
          window.clearTimeout(clickTimer.current);
          clickTimer.current = window.setTimeout(() => openEditor({ collection: "tasks", id: task.id }), 230);
        } else openEditor({ collection: "tasks", id: task.id });
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter") openEditor({ collection: "tasks", id: task.id });
        if (e.key === " ") (e.preventDefault(), done ? reopen(task.id) : complete(task.id));
        if (e.key === "Delete") deleteTask(task.id);
        if (e.key === "F2") (e.preventDefault(), setEditing(true));
      }}
      className={clsx(
        "group relative flex cursor-default items-center gap-3 rounded-xl px-3 py-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-accent",
        selected ? "bg-accent-soft" : "hover:bg-panel-2",
      )}
    >
      <TaskCheck done={done} priority={task.priority} onToggle={() => (done ? reopen(task.id) : complete(task.id))} size={20} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {editing ? (
            <input
              autoFocus
              defaultValue={task.title}
              aria-label="Titolo dell'attività"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") {
                  e.currentTarget.value = task.title;
                  e.currentTarget.blur();
                }
              }}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== task.title) updateTask(task.id, { title: v });
                setEditing(false);
              }}
              className="-my-0.5 min-w-0 flex-1 rounded-md border border-accent bg-panel px-1.5 py-0.5 text-[14px] font-medium outline-none"
            />
          ) : (
            <span
              title="Doppio clic per rinominare"
              data-title="1"
              onDoubleClick={(e) => {
                e.stopPropagation();
                window.clearTimeout(clickTimer.current);
                setEditing(true);
              }}
              className={clsx("truncate text-[14px] leading-snug", done ? "text-faint line-through" : "font-medium")}
            >
              {task.title}
            </span>
          )}
          {!done && task.priority >= 3 && <Flag size={12} className="shrink-0" style={{ color: PRIORITY_COLORS[task.priority] }} fill={PRIORITY_COLORS[task.priority]} />}
        </div>
        {!done && (
          <div className="mt-1 empty:hidden">
            <TaskMeta task={task} showProject={showProject} now={now} />
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
        <IconButton title="Modifica (Invio) · doppio clic sul titolo per rinominare" onClick={() => openEditor({ collection: "tasks", id: task.id })}>
          <Pencil size={14} />
        </IconButton>
        {!done && <SnoozeMenu task={task} />}
        <IconButton title="Elimina (Canc)" className="hover:text-danger" onClick={() => deleteTask(task.id)}>
          <Trash2 size={15} />
        </IconButton>
      </div>
    </div>
  );
}

export function TaskList({ tasks, empty, showProject }: { tasks: Task[]; empty?: React.ReactNode; showProject?: boolean; compact?: boolean }) {
  if (tasks.length === 0) return <>{empty}</>;
  return (
    <div className="flex flex-col">
      {tasks.map((t) => (
        <TaskRow key={t.id} task={t} showProject={showProject} />
      ))}
    </div>
  );
}

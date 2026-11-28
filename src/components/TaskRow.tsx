import clsx from "clsx";
import { AlarmClock, CalendarClock, CheckSquare, Clock, Hourglass, ListTree, Paperclip, Repeat, User } from "lucide-react";
import { datePart, formatWhen, hasTime, relativeDay, todayISO } from "../core/dates";
import { describeRecurrence } from "../core/recurrence";
import { daysOverdue, isOverdue } from "../core/selectors";
import type { Task } from "../core/types";
import { useMemo } from "react";
import { list, useHub } from "../store/hub";
import { useUi } from "../store/ui";
import { useCategory } from "./hooks";
import { SnoozeMenu } from "./SnoozeMenu";
import { Badge, TaskCheck } from "./ui";

export function DueBadge({ task, now }: { task: Task; now?: Date }) {
  if (!task.due) return null;
  const n = now ?? new Date();
  const today = todayISO(n);
  const overdue = isOverdue(task, n);
  const done = task.status === "done" || task.status === "cancelled";
  if (overdue) {
    const d = daysOverdue(task, n);
    return (
      <Badge color="var(--danger)" title={`Scadenza: ${formatWhen(task.due)}`}>
        <AlarmClock size={11} />
        {d === 0 ? `scaduta ${task.due.slice(11, 16)}` : d === 1 ? "ieri · 1 g di ritardo" : `${d} g di ritardo`}
      </Badge>
    );
  }
  const isToday = datePart(task.due) === today;
  return (
    <Badge color={done ? undefined : isToday ? "var(--warn)" : undefined}>
      <CalendarClock size={11} />
      {relativeDay(datePart(task.due), today)}
      {hasTime(task.due) && ` ${task.due.slice(11, 16)}`}
    </Badge>
  );
}

export function TaskMeta({ task, showProject = true, now }: { task: Task; showProject?: boolean; now?: Date }) {
  const project = useHub((s) => (task.projectId ? s.projects[task.projectId] : undefined));
  const allTasks = useHub((s) => s.tasks);
  const subtasks = useMemo(() => list(allTasks).filter((t) => t.parentId === task.id), [allTasks, task.id]);
  const category = useCategory(task.categoryId);
  const checklistDone = task.checklist.filter((c) => c.done).length;
  const subDone = subtasks.filter((t) => t.status === "done").length;
  return (
    <div className="flex flex-wrap items-center gap-1">
      <DueBadge task={task} now={now} />
      {task.plannedStart && (
        <Badge title="Fascia pianificata">
          <Clock size={11} />
          {relativeDay(datePart(task.plannedStart))} {task.plannedStart.slice(11, 16)}
          {task.plannedEnd && `–${task.plannedEnd.slice(11, 16)}`}
        </Badge>
      )}
      {task.status === "waiting" && task.waiting && (
        <Badge color="#a855f7">
          <Hourglass size={11} />
          {task.waiting.who}
          {task.waiting.followUp && ` · sollecito ${relativeDay(task.waiting.followUp)}`}
        </Badge>
      )}
      {task.status === "doing" && <Badge color="#0ea5e9">In corso</Badge>}
      {showProject && project && (
        <Badge>
          <span className="h-2 w-2 rounded-full" style={{ background: project.color }} />
          {project.name}
        </Badge>
      )}
      {category && !project && (
        <Badge>
          <span className="h-2 w-2 rounded-full" style={{ background: category.color }} />
          {category.name}
        </Badge>
      )}
      {task.recurrence && (
        <Badge title={describeRecurrence(task.recurrence)}>
          <Repeat size={11} />
        </Badge>
      )}
      {task.checklist.length > 0 && (
        <Badge>
          <CheckSquare size={11} />
          {checklistDone}/{task.checklist.length}
        </Badge>
      )}
      {subtasks.length > 0 && (
        <Badge>
          <ListTree size={11} />
          {subDone}/{subtasks.length}
        </Badge>
      )}
      {task.estimate && <Badge>{task.estimate >= 60 ? `${Math.floor(task.estimate / 60)}h${task.estimate % 60 ? String(task.estimate % 60).padStart(2, "0") : ""}` : `${task.estimate}m`}</Badge>}
      {task.people.map((p) => (
        <Badge key={p}>
          <User size={11} />
          {p}
        </Badge>
      ))}
      {task.tags.map((t) => (
        <Badge key={t} color="#0d9488">
          #{t}
        </Badge>
      ))}
      {task.attachments.length > 0 && (
        <Badge>
          <Paperclip size={11} />
          {task.attachments.length}
        </Badge>
      )}
    </div>
  );
}

export function TaskRow({ task, reasons, showProject = true, compact, draggable = true, now }: { task: Task; reasons?: string[]; showProject?: boolean; compact?: boolean; draggable?: boolean; now?: Date }) {
  const complete = useHub((s) => s.completeTask);
  const reopen = useHub((s) => s.reopenTask);
  const openEditor = useUi((s) => s.openEditor);
  const selected = useUi((s) => s.editor?.id === task.id);
  const done = task.status === "done" || task.status === "cancelled";
  return (
    <div
      role="button"
      tabIndex={0}
      draggable={draggable && !done}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/task-id", task.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={() => openEditor({ collection: "tasks", id: task.id })}
      onKeyDown={(e) => {
        if (e.key === "Enter") openEditor({ collection: "tasks", id: task.id });
      }}
      className={clsx(
        "group flex cursor-default items-start gap-2.5 rounded-lg px-2 transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent",
        compact ? "py-1.5" : "py-2",
        selected && "bg-accent-soft hover:bg-accent-soft",
      )}
    >
      <div className="pt-px">
        <TaskCheck done={done} priority={task.priority} onToggle={() => (done ? reopen(task.id) : complete(task.id))} />
      </div>
      <div className="min-w-0 flex-1">
        <div className={clsx("text-[13.5px] leading-snug", done && "text-faint line-through", task.status === "cancelled" && "italic")}>{task.title}</div>
        {!compact && (
          <div className="mt-1">
            <TaskMeta task={task} showProject={showProject} now={now} />
          </div>
        )}
        {compact && (task.due || task.plannedStart) && (
          <div className="mt-0.5">
            <DueBadge task={task} now={now} />
          </div>
        )}
        {reasons && reasons.length > 0 && <div className="mt-1 text-[11.5px] text-muted">{reasons.join(" · ")}</div>}
      </div>
      {!done && (
        <div className="flex opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <SnoozeMenu task={task} />
        </div>
      )}
    </div>
  );
}

export function TaskList({ tasks, empty, showProject, compact }: { tasks: Task[]; empty?: React.ReactNode; showProject?: boolean; compact?: boolean }) {
  if (tasks.length === 0) return <>{empty}</>;
  return (
    <div className="flex flex-col">
      {tasks.map((t) => (
        <TaskRow key={t.id} task={t} showProject={showProject} compact={compact} />
      ))}
    </div>
  );
}

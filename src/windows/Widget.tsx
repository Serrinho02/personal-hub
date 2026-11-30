import { ExternalLink, ListChecks, Lock, Pin, PinOff, StickyNote, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNow } from "../components/hooks";
import { QuickAdd } from "../components/QuickAdd";
import { Toasts } from "../components/Shell";
import { SnoozeMenu } from "../components/SnoozeMenu";
import { DueBadge } from "../components/TaskRow";
import { IconButton, TaskCheck } from "../components/ui";
import { isOpen } from "../core/selectors";
import type { Task } from "../core/types";
import { useBackendEvents, useTheme } from "../effects";
import { backend } from "../lib/backend";
import { groupTasks } from "../pages/Tasks";
import { useHub, useTasks } from "../store/hub";

function Row({ task, now }: { task: Task; now: Date }) {
  const complete = useHub((s) => s.completeTask);
  return (
    <div className="group flex items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-panel-2">
      <div className="pt-px">
        <TaskCheck size={17} done={task.status === "done"} priority={task.priority} onToggle={() => complete(task.id)} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium leading-snug">{task.title}</div>
        {task.due && (
          <div className="mt-1">
            <DueBadge task={task} now={now} />
          </div>
        )}
      </div>
      <div className="flex opacity-0 transition-opacity group-hover:opacity-100">
        <SnoozeMenu task={task} />
        <IconButton title="Apri nell'app" onClick={() => backend().windowShow("main", `task:${task.id}`)}>
          <ExternalLink size={13} />
        </IconButton>
      </div>
    </div>
  );
}

/** Widget sempre in primo piano: le attività da fare adesso, con aggiunta rapida. */
export function WidgetApp() {
  useTheme();
  useBackendEvents();
  const status = useHub((s) => s.status);
  const tasks = useTasks();
  const now = useNow(30_000);
  const [pinned, setPinned] = useState(true);
  useEffect(() => {
    useHub.getState().boot();
  }, []);
  const groups = useMemo(() => {
    const g = groupTasks(
      tasks.filter((t) => isOpen(t) && !t.parentId),
      now,
    );
    // nel widget: ritardo, oggi, domani e le più importanti senza data
    return g
      .filter((x) => ["overdue", "today", "tomorrow", "nodate"].includes(x.key))
      .map((x) => (x.key === "nodate" ? { ...x, title: "Senza data", tasks: x.tasks.slice(0, 5) } : x));
  }, [tasks, now]);

  return (
    <div className="app-bg flex h-full flex-col overflow-hidden">
      <header data-tauri-drag-region className="flex h-10 shrink-0 items-center gap-1 pl-3 pr-1">
        <span className="grad pointer-events-none flex h-5 w-5 items-center justify-center rounded-md text-white">
          <ListChecks size={12} />
        </span>
        <span data-tauri-drag-region className="ml-1 flex-1 text-[12.5px] font-semibold capitalize">
          {now.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}
        </span>
        <IconButton
          title={pinned ? "Non tenere in primo piano" : "Tieni in primo piano"}
          onClick={() => {
            backend().setAlwaysOnTop(!pinned);
            setPinned(!pinned);
          }}
        >
          {pinned ? <Pin size={13} /> : <PinOff size={13} />}
        </IconButton>
        <IconButton title="Blocco appunti" onClick={() => backend().windowShow("notepad")}>
          <StickyNote size={13} />
        </IconButton>
        <IconButton title="Apri Personal Hub" onClick={() => backend().windowShow("main")}>
          <ExternalLink size={13} />
        </IconButton>
        <IconButton title="Nascondi" onClick={() => backend().windowHide("widget")}>
          <X size={14} />
        </IconButton>
      </header>
      {status === "sealed" ? (
        <button type="button" onClick={() => backend().windowShow("main")} className="m-3 flex items-center justify-center gap-2 rounded-xl border border-line bg-panel p-4 text-[12.5px] text-muted hover:text-text">
          <Lock size={14} /> Bloccato: apri Personal Hub per sbloccare
        </button>
      ) : status !== "ready" ? (
        <div className="p-4 text-center text-[12px] text-muted">Apri Personal Hub per scegliere la cartella dei dati.</div>
      ) : (
        <>
          <div className="px-2.5 pb-2">
            <QuickAdd placeholder="Aggiungi… (es. «chiamare Marco domani alle 10»)" />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
            {groups.map((g) => (
              <section key={g.key} className="mb-2.5">
                <div className={`px-2 pb-1 text-[10.5px] font-bold uppercase tracking-[0.08em] ${g.tone === "danger" ? "text-danger" : g.tone === "accent" ? "text-accent" : "text-muted"}`}>
                  {g.title} <span className="font-medium text-faint">{g.tasks.length}</span>
                </div>
                <div className="card p-1">
                  {g.tasks.map((t) => (
                    <Row key={t.id} task={t} now={now} />
                  ))}
                </div>
              </section>
            ))}
            {groups.length === 0 && <div className="px-3 py-8 text-center text-[12.5px] text-faint">Niente in sospeso.</div>}
          </div>
        </>
      )}
      <Toasts />
    </div>
  );
}

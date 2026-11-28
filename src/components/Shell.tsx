import clsx from "clsx";
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ClipboardCheck,
  FolderKanban,
  Hourglass,
  Inbox,
  Info,
  ListTodo,
  Network,
  Moon,
  NotebookPen,
  PanelRightOpen,
  Search,
  Settings as SettingsIcon,
  Sun,
  Sunrise,
  Trash2,
  X,
  XCircle,
  StickyNote,
} from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { addDaysISO, datePart, todayISO } from "../core/dates";
import { computeFocus, followUpDue, isOpen, isOverdue } from "../core/selectors";
import { backend } from "../lib/backend";
import { list, useEvents, useHub, useTasks } from "../store/hub";
import { useUi, type Page } from "../store/ui";
import { useNow } from "./hooks";
import { Button, Kbd, Modal } from "./ui";

function NavItem({ page, icon, label, count, tone, id }: { page: Page; icon: ReactNode; label: string; count?: number; tone?: "danger"; id?: string }) {
  const route = useUi((s) => s.route);
  const navigate = useUi((s) => s.navigate);
  const active = route.page === page && (id === undefined || route.id === id);
  return (
    <button
      type="button"
      onClick={() => navigate({ page, id })}
      className={clsx("flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors", active ? "bg-accent-soft font-medium text-accent" : "text-text/85 hover:bg-hover")}
    >
      <span className={clsx("shrink-0", active ? "text-accent" : "text-muted")}>{icon}</span>
      <span className="flex-1 truncate text-left">{label}</span>
      {!!count && <span className={clsx("text-[11px] tabular", tone === "danger" ? "font-semibold text-danger" : "text-faint")}>{count}</span>}
    </button>
  );
}

export function Sidebar() {
  const tasks = useTasks();
  const events = useEvents();
  const inbox = useHub((s) => s.inbox);
  const projects = useHub((s) => s.projects);
  const settings = useHub((s) => s.settings);
  const updateSettings = useHub((s) => s.updateSettings);
  const setPalette = useUi((s) => s.setPalette);
  const now = useNow();
  const counts = useMemo(() => {
    const today = todayISO(now);
    const week = addDaysISO(today, 7);
    const open = tasks.filter(isOpen);
    return {
      focus: computeFocus(tasks, events, settings, projects, now).entries.length,
      overdue: open.filter((t) => isOverdue(t, now)).length,
      upcoming: open.filter((t) => t.due && datePart(t.due) > today && datePart(t.due) <= week).length,
      waiting: open.filter((t) => t.status === "waiting").length,
      followUps: open.filter((t) => followUpDue(t, today)).length,
      open: open.length,
    };
  }, [tasks, events, settings, projects, now]);
  const activeProjects = list(projects)
    .filter((p) => p.status === "active")
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 8);
  const dark = settings.theme === "dark" || (settings.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-line bg-panel">
      <div className="flex items-center gap-2 px-4 pb-2 pt-4">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-white">
          <CheckCircle2 size={16} />
        </div>
        <span className="text-[14px] font-semibold">Personal Hub</span>
      </div>
      <button type="button" onClick={() => setPalette(true)} className="mx-3 mb-2 mt-1 flex h-8 items-center gap-2 rounded-md border border-line bg-panel-2 px-2.5 text-[12.5px] text-muted hover:bg-hover">
        <Search size={14} />
        <span className="flex-1 text-left">Cerca o esegui…</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <nav className="flex-1 overflow-y-auto px-2 pb-2">
        <NavItem page="today" icon={<Sunrise size={16} />} label="Oggi" count={counts.overdue || counts.focus} tone={counts.overdue ? "danger" : undefined} />
        <NavItem page="inbox" icon={<Inbox size={16} />} label="Inbox" count={Object.keys(inbox).length} />
        <NavItem page="upcoming" icon={<CalendarRange size={16} />} label="Prossimi 7 giorni" count={counts.upcoming} />
        <NavItem page="calendar" icon={<CalendarDays size={16} />} label="Calendario" />
        <NavItem page="tasks" icon={<ListTodo size={16} />} label="Tutte le attività" count={counts.open} />
        <NavItem page="waiting" icon={<Hourglass size={16} />} label="In attesa" count={counts.followUps || counts.waiting} tone={counts.followUps ? "danger" : undefined} />
        <NavItem page="notes" icon={<NotebookPen size={16} />} label="Note" />
        <NavItem page="diagrams" icon={<Network size={16} />} label="Diagrammi" />
        <div className="mb-1 mt-4 flex items-center px-2.5 text-[11px] font-semibold uppercase tracking-wide text-faint">
          <span className="flex-1">Progetti</span>
        </div>
        <NavItem page="projects" icon={<FolderKanban size={16} />} label="Tutti i progetti" />
        {activeProjects.map((p) => (
          <NavItem key={p.id} page="project" id={p.id} icon={<span className="ml-1 mr-0.5 block h-2 w-2 rounded-full" style={{ background: p.color }} />} label={p.name} />
        ))}
        <div className="mb-1 mt-4 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-faint">Sistema</div>
        <NavItem page="review" icon={<ClipboardCheck size={16} />} label="Revisione settimanale" />
        <NavItem page="stats" icon={<BarChart3 size={16} />} label="Statistiche" />
        <NavItem page="trash" icon={<Trash2 size={16} />} label="Cestino" />
        <NavItem page="settings" icon={<SettingsIcon size={16} />} label="Impostazioni" />
      </nav>
      <div className="flex items-center gap-1 border-t border-line px-3 py-2">
        <button
          type="button"
          title={dark ? "Tema chiaro" : "Tema scuro"}
          onClick={() => updateSettings({ theme: dark ? "light" : "dark" })}
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-hover"
        >
          {dark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        {backend().isDesktop && (
          <button type="button" title="Apri il widget" onClick={() => backend().windowShow("widget")} className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted hover:bg-hover">
            <PanelRightOpen size={15} /> Widget
          </button>
        )}
        {backend().isDesktop && (
          <button type="button" title="Blocco appunti sempre a portata di mano" onClick={() => backend().windowShow("notepad")} className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted hover:bg-hover">
            <StickyNote size={15} /> Appunti
          </button>
        )}
        <div className="flex-1" />
        <span className="text-[10.5px] text-faint">{settings.shortcut.replace("Space", "Spazio")}</span>
      </div>
    </aside>
  );
}

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="anim-fade pointer-events-auto flex max-w-[560px] items-center gap-3 rounded-lg border border-line bg-panel px-3.5 py-2.5 text-[13px] shadow-xl">
          {t.kind === "success" && <CheckCircle2 size={16} className="shrink-0 text-ok" />}
          {t.kind === "info" && <Info size={16} className="shrink-0 text-accent" />}
          {t.kind === "warning" && <AlertTriangle size={16} className="shrink-0 text-warn" />}
          {t.kind === "error" && <XCircle size={16} className="shrink-0 text-danger" />}
          <span className="flex-1">{t.message}</span>
          {t.action && (
            <button
              type="button"
              className="font-semibold text-accent hover:underline"
              onClick={() => {
                t.action!.run();
                dismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          <button type="button" aria-label="Chiudi" onClick={() => dismiss(t.id)} className="text-faint hover:text-text">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog() {
  const req = useUi((s) => s.confirmReq);
  if (!req) return null;
  return (
    <Modal
      open
      onClose={() => req.resolve(false)}
      title={req.title}
      width={440}
      footer={
        <>
          <Button onClick={() => req.resolve(false)}>Annulla</Button>
          <Button variant={req.danger ? "danger" : "primary"} autoFocus onClick={() => req.resolve(true)}>
            {req.confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-[13px] leading-relaxed text-muted">{req.message}</p>
    </Modal>
  );
}

export function PageHeader({ title, subtitle, actions, icon }: { title: string; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-end gap-3 px-8 pb-4 pt-7">
      {icon && <div className="mb-1 text-accent">{icon}</div>}
      <div className="min-w-0 flex-1">
        <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
        {subtitle && <div className="mt-0.5 text-[13px] text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

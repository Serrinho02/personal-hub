import clsx from "clsx";
import { AlertTriangle, CheckCircle2, Info, ListChecks, Lock, Moon, Network, NotebookPen, PanelRightOpen, Plus, Search, Settings as SettingsIcon, StickyNote, Sun, Trash2, X, XCircle } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { blankProject } from "../core/model";
import { isOpen, isOverdue } from "../core/selectors";
import { backend } from "../lib/backend";
import { list, useHub, useTasks } from "../store/hub";
import { useUi, type Page } from "../store/ui";
import { useNow } from "./hooks";
import { Button, Kbd, Modal } from "./ui";

function NavItem({ page, icon, label, count, tone, id, hint }: { page: Page; icon: ReactNode; label: string; count?: number; tone?: "danger"; id?: string; hint?: string }) {
  const route = useUi((s) => s.route);
  const navigate = useUi((s) => s.navigate);
  const active = (route.page === page || (page === "diagrams" && route.page === "diagram")) && (id === undefined || route.id === id);
  return (
    <button
      type="button"
      title={hint}
      onClick={() => navigate({ page, id })}
      className={clsx(
        "group flex h-9 w-full items-center gap-3 rounded-xl px-3 text-[13.5px] transition-all",
        active ? "bg-panel font-semibold text-text shadow-[0_1px_2px_rgba(0,0,0,.05),0_4px_14px_-6px_rgba(0,0,0,.15)]" : "text-text/75 hover:bg-panel/60 hover:text-text",
      )}
    >
      <span className={clsx("shrink-0 transition-colors", active ? "text-accent" : "text-muted group-hover:text-text")}>{icon}</span>
      <span className="flex-1 truncate text-left">{label}</span>
      {!!count && <span className={clsx("rounded-full px-1.5 text-[11px] font-semibold tabular", tone === "danger" ? "bg-danger text-white" : "text-faint")}>{count}</span>}
    </button>
  );
}

export function Sidebar() {
  const tasks = useTasks();
  const projects = useHub((s) => s.projects);
  const settings = useHub((s) => s.settings);
  const updateSettings = useHub((s) => s.updateSettings);
  const setPalette = useUi((s) => s.setPalette);
  const setProjectDraft = useUi((s) => s.setProjectDraft);
  const now = useNow();
  const counts = useMemo(() => {
    const open = tasks.filter((t) => isOpen(t) && !t.parentId);
    return { open: open.length, overdue: open.filter((t) => isOverdue(t, now)).length };
  }, [tasks, now]);
  const activeProjects = list(projects)
    .filter((p) => p.status !== "archived" && p.status !== "done")
    .sort((a, b) => a.name.localeCompare(b.name));
  const dark = settings.theme === "dark" || (settings.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  return (
    <aside className="flex h-full w-[248px] shrink-0 flex-col px-3 pb-3 pt-4">
      <div className="flex items-center gap-2.5 px-2 pb-4">
        <div className="grad flex h-8 w-8 items-center justify-center rounded-[10px] text-white shadow-[0_6px_16px_-6px_var(--accent)]">
          <CheckCircle2 size={17} strokeWidth={2.4} />
        </div>
        <div className="leading-tight">
          <div className="text-[14.5px] font-bold tracking-tight">Personal Hub</div>
        </div>
      </div>
      <button type="button" onClick={() => setPalette(true)} className="glass mb-4 flex h-9 items-center gap-2 rounded-xl border border-line px-3 text-[12.5px] text-muted transition-colors hover:text-text">
        <Search size={14} />
        <span className="flex-1 text-left">Cerca ovunque…</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <nav className="flex flex-col gap-0.5">
        <NavItem page="tasks" icon={<ListChecks size={18} />} label="Attività" count={counts.overdue || counts.open} tone={counts.overdue ? "danger" : undefined} hint={counts.overdue ? `${counts.overdue} in ritardo` : undefined} />
        <NavItem page="notes" icon={<NotebookPen size={18} />} label="Appunti" />
        <NavItem page="diagrams" icon={<Network size={18} />} label="Diagrammi" />
      </nav>
      <div className="mb-1 mt-6 flex items-center px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">
        <button type="button" className="flex-1 text-left uppercase tracking-[0.08em] hover:text-text" onClick={() => useUi.getState().navigate({ page: "projects" })}>
          Progetti
        </button>
        <button type="button" title="Nuovo progetto" aria-label="Nuovo progetto" onClick={() => setProjectDraft(blankProject())} className="rounded p-0.5 hover:bg-panel hover:text-text">
          <Plus size={14} />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {activeProjects.map((p) => (
          <NavItem key={p.id} page="project" id={p.id} icon={<span className="mx-[3px] block h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />} label={p.name} />
        ))}
        {activeProjects.length === 0 && <div className="px-3 py-1 text-[12px] text-faint">Nessun progetto</div>}
      </div>
      <div className="mt-2 flex flex-col gap-0.5 border-t border-line pt-2">
        <NavItem page="trash" icon={<Trash2 size={16} />} label="Cestino" />
        <NavItem page="settings" icon={<SettingsIcon size={16} />} label="Impostazioni" />
      </div>
      <div className="mt-2 flex items-center gap-1 px-1">
        <IconPill title={dark ? "Tema chiaro" : "Tema scuro"} onClick={() => updateSettings({ theme: dark ? "light" : "dark" })}>
          {dark ? <Sun size={15} /> : <Moon size={15} />}
        </IconPill>
        {backend().isDesktop && (
          <>
            <IconPill title="Blocco appunti sempre aperto" onClick={() => backend().windowShow("notepad")}>
              <StickyNote size={15} />
            </IconPill>
            <IconPill title="Widget sul desktop" onClick={() => backend().windowShow("widget")}>
              <PanelRightOpen size={15} />
            </IconPill>
          </>
        )}
        <VaultLockButton />
        <div className="flex-1" />
        <span className="text-[10.5px] text-faint" title="Cattura rapida da qualsiasi programma">
          {settings.shortcut.replace("Space", "Spazio")}
        </span>
      </div>
    </aside>
  );
}

function IconPill({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-panel hover:text-text">
      {children}
    </button>
  );
}

/** Blocca subito i dati cifrati (serve di nuovo la password o la chiave ricordata). */
function VaultLockButton() {
  const vault = useHub((s) => s.vault);
  if (!vault?.encrypted) return null;
  return (
    <IconPill title="Blocca ora" onClick={() => useHub.getState().lockVault()}>
      <Lock size={15} />
    </IconPill>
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

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-end gap-3 px-10 pb-5 pt-9">
      <div className="min-w-0 flex-1">
        <h1 className="text-[28px] font-bold tracking-tight">{title}</h1>
        {subtitle && <div className="mt-1 text-[13.5px] text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}


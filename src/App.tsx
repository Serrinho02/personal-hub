import { AlertTriangle, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Briefing } from "./components/Briefing";
import { CommandPalette } from "./components/CommandPalette";
import { EventEditor } from "./components/EventEditor";
import { ProjectEditor } from "./components/ProjectEditor";
import { QuickAdd } from "./components/QuickAdd";
import { ConfirmDialog, Sidebar, Toasts } from "./components/Shell";
import { TaskEditor } from "./components/TaskEditor";
import { Modal } from "./components/ui";
import { useBackendEvents, useMainEffects, useTheme } from "./effects";
import { backend } from "./lib/backend";
import { CalendarPage } from "./pages/Calendar";
import { DiagramEditorPage, DiagramsPage } from "./pages/Diagrams";
import { InboxPage, TasksPage, UpcomingPage, WaitingPage } from "./pages/Lists";
import { NotesPage } from "./pages/Notes";
import { ProjectPage, ProjectsPage } from "./pages/Projects";
import { ReviewPage } from "./pages/Review";
import { SettingsPage } from "./pages/Settings";
import { LockedScreen, SetupScreen } from "./pages/Setup";
import { StatsPage } from "./pages/Stats";
import { TodayPage } from "./pages/Today";
import { TrashPage } from "./pages/Trash";
import { useHub } from "./store/hub";
import { useUi } from "./store/ui";

function Page() {
  const route = useUi((s) => s.route);
  switch (route.page) {
    case "today":
      return <TodayPage />;
    case "inbox":
      return <InboxPage />;
    case "tasks":
      return <TasksPage />;
    case "upcoming":
      return <UpcomingPage />;
    case "waiting":
      return <WaitingPage />;
    case "calendar":
      return <CalendarPage />;
    case "projects":
      return <ProjectsPage />;
    case "project":
      return <ProjectPage id={route.id!} />;
    case "notes":
      return <NotesPage />;
    case "diagrams":
      return <DiagramsPage />;
    case "diagram":
      return <DiagramEditorPage key={route.id} id={route.id!} />;
    case "review":
      return <ReviewPage />;
    case "stats":
      return <StatsPage />;
    case "trash":
      return <TrashPage />;
    case "settings":
      return <SettingsPage />;
  }
}

function Overlays() {
  const editor = useUi((s) => s.editor);
  const openEditor = useUi((s) => s.openEditor);
  const eventDraft = useUi((s) => s.eventDraft);
  const setEventDraft = useUi((s) => s.setEventDraft);
  const projectDraft = useUi((s) => s.projectDraft);
  const setProjectDraft = useUi((s) => s.setProjectDraft);
  const storedEvent = useHub((s) => (editor?.collection === "events" ? s.events[editor.id] : undefined));
  const navigate = useUi((s) => s.navigate);
  useEffect(() => {
    if (editor?.collection === "projects") {
      navigate({ page: "project", id: editor.id });
      openEditor(null);
    } else if (editor?.collection === "notes") {
      navigate({ page: "notes", id: editor.id });
      openEditor(null);
    }
  }, [editor, navigate, openEditor]);
  return (
    <>
      {eventDraft && <EventEditor event={eventDraft} isNew onClose={() => setEventDraft(null)} />}
      {storedEvent && <EventEditor event={storedEvent} isNew={false} onClose={() => openEditor(null)} />}
      {projectDraft && <ProjectEditor project={projectDraft} onClose={() => setProjectDraft(null)} onSaved={(p) => !projectDraft.rev && navigate({ page: "project", id: p.id })} />}
      <CommandPalette />
      <Briefing />
      <ConfirmDialog />
      <Toasts />
    </>
  );
}

function QuickAddModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Aggiunta rapida" width={640}>
      <QuickAdd autoFocus big onCreated={onClose} />
      <p className="mt-3 text-[12px] text-muted">Con una data o un orario diventa un'attività; altrimenti finisce nell'Inbox. Esempi: «Pagare bolletta luce entro il 15 !alta», «Call con Marco domani alle 15 #OOBM», «Report ogni lunedì alle 9».</p>
    </Modal>
  );
}

export function MainApp() {
  const status = useHub((s) => s.status);
  const error = useHub((s) => s.error);
  const lockTaken = useHub((s) => s.lockTaken);
  const editor = useUi((s) => s.editor);
  const openEditor = useUi((s) => s.openEditor);
  const [quickOpen, setQuickOpen] = useState(false);
  useTheme();
  useBackendEvents();
  useMainEffects();

  useEffect(() => {
    useHub.getState().boot().finally(() => backend().appReady().catch(() => {}));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        useUi.getState().setPalette(!useUi.getState().paletteOpen);
      } else if (e.ctrlKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setQuickOpen(true);
      } else if (e.key === "Escape" && useUi.getState().editor && !typing) {
        openEditor(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openEditor]);

  if (status === "booting")
    return (
      <div className="flex h-full items-center justify-center text-muted">
        <Loader2 className="animate-spin" />
      </div>
    );
  if (status === "setup") return <SetupScreen />;
  if (status === "locked") return <LockedScreen />;
  if (status === "error")
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
        <AlertTriangle className="text-danger" />
        <div className="font-medium">Impossibile avviare Personal Hub</div>
        <div className="max-w-lg text-[13px] text-muted">{error}</div>
        <button type="button" className="mt-2 text-accent hover:underline" onClick={() => useHub.setState({ status: "setup" })}>
          Scegli la cartella dei dati
        </button>
      </div>
    );

  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="relative flex min-w-0 flex-1 flex-col">
        {!backend().isDesktop && <div className="bg-warn-soft px-4 py-1 text-center text-[11.5px] text-warn">Anteprima nel browser: i dati restano in questo browser. Nell'app desktop vengono salvati come file JSON.</div>}
        {lockTaken && (
          <div className="flex items-center gap-2 bg-danger-soft px-4 py-1.5 text-[12.5px] text-danger">
            <AlertTriangle size={14} /> La cartella dati è stata aperta anche su {lockTaken.host}. Chiudi l'app su uno dei due PC per evitare conflitti.
            <button type="button" className="ml-auto" onClick={() => useHub.setState({ lockTaken: null })} aria-label="Chiudi avviso">
              <X size={14} />
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1">
          <Page />
        </div>
      </main>
      {editor?.collection === "tasks" && (
        <aside key={editor.id} className="anim-slide w-[480px] shrink-0 border-l border-line bg-panel shadow-xl">
          <TaskEditor id={editor.id} />
        </aside>
      )}
      <QuickAddModal open={quickOpen} onClose={() => setQuickOpen(false)} />
      <Overlays />
    </div>
  );
}

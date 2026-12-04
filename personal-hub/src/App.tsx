import { AlertTriangle, Loader2, ShieldCheck, X } from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { ShortcutsSheet } from "./components/ShortcutsSheet";
import { Tour, tourDone } from "./components/Tour";
import { UpdateBanner } from "./components/UpdateBanner";
import { CommandPalette } from "./components/CommandPalette";
import { ProjectEditor } from "./components/ProjectEditor";
import { QuickAdd } from "./components/QuickAdd";
import { ConfirmDialog, Sidebar, Toasts } from "./components/Shell";
import { TaskEditor } from "./components/TaskEditor";
import { Button, Modal } from "./components/ui";
import { useBackendEvents, useMainEffects, useTheme, useFulltextIndexer } from "./effects";
import { backend } from "./lib/backend";
import { DiagramEditorPage, DiagramsPage } from "./pages/Diagrams";
import { NetworkPage } from "./pages/Network";
import { NotesPage } from "./pages/Notes";
import { ProjectPage, ProjectsPage } from "./pages/Projects";
import { SettingsPage } from "./pages/Settings";
import { LockedScreen, SetupScreen } from "./pages/Setup";
import { TasksPage } from "./pages/Tasks";
import { TrashPage } from "./pages/Trash";
import { EnableEncryptionDialog, UnlockScreen } from "./pages/Vault";
import { useHub } from "./store/hub";
import { useUi } from "./store/ui";

function Page() {
  const route = useUi((s) => s.route);
  switch (route.page) {
    case "tasks":
      return <TasksPage />;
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
    case "network":
      return <NetworkPage openDevice={route.id} />;
    case "trash":
      return <TrashPage />;
    case "settings":
      return <SettingsPage />;
    default:
      return <TasksPage />;
  }
}

function Overlays() {
  const editor = useUi((s) => s.editor);
  const openEditor = useUi((s) => s.openEditor);
  const projectDraft = useUi((s) => s.projectDraft);
  const setProjectDraft = useUi((s) => s.setProjectDraft);
  const navigate = useUi((s) => s.navigate);
  useEffect(() => {
    if (editor?.collection === "projects") {
      navigate({ page: "project", id: editor.id });
      openEditor(null);
    } else if (editor?.collection === "notes") {
      navigate({ page: "notes", id: editor.id });
      openEditor(null);
    } else if (editor?.collection === "events") {
      openEditor(null);
    }
  }, [editor, navigate, openEditor]);
  return (
    <>
      {projectDraft && (
        <ProjectEditor
          project={projectDraft}
          onClose={() => setProjectDraft(null)}
          onSaved={(p) =>
            !projectDraft.rev && navigate({ page: "project", id: p.id })
          }
        />
      )}
      <CommandPalette />
      <ShortcutsMount />
      <Tour />
      <UpdateBanner />
      <ConfirmDialog />
      <Toasts />
    </>
  );
}

function QuickAddModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Nuova attività" width={640}>
      <QuickAdd autoFocus big onCreated={onClose} />
      <p className="mt-3 text-[12px] text-muted">
        Esempi: «Pagare bolletta luce entro il 15 !alta», «Call con Marco domani
        alle 15 #OBM», «Report ogni lunedì alle 9».
      </p>
    </Modal>
  );
}

/** Invito (una volta) a proteggere i dati con una password, se la cartella è in chiaro. */
function EncryptionPrompt() {
  const vault = useHub((s) => s.vault);
  const dismissed = useHub((s) => s.settings.encryptionPromptDismissed);
  const [open, setOpen] = useState(false);
  const show = vault && !vault.encrypted && !dismissed;
  const dismiss = () =>
    useHub.getState().updateSettings({ encryptionPromptDismissed: true });
  return (
    <>
      {show && (
        <div className="mx-10 mt-4 flex items-center gap-3 rounded-2xl border border-accent/30 bg-accent-soft px-4 py-3 text-[13px]">
          <ShieldCheck size={18} className="shrink-0 text-accent" />
          <span className="flex-1">
            <b>Proteggi i tuoi dati con una password.</b>{" "}
            <span className="text-muted">
              Ora sono salvati in chiaro nella cartella (e su OneDrive).
            </span>
          </span>
          <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
            Attiva la cifratura
          </Button>
          <button
            type="button"
            onClick={dismiss}
            className="text-[12px] text-muted hover:text-text"
          >
            Più tardi
          </button>
        </div>
      )}
      <EnableEncryptionDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function MainApp() {
  const status = useHub((s) => s.status);
  const error = useHub((s) => s.error);
  const lockTaken = useHub((s) => s.lockTaken);
  const editor = useUi((s) => s.editor);
  const openEditor = useUi((s) => s.openEditor);
  const page = useUi((s) => s.route.page);
  const [quickOpen, setQuickOpen] = useState(false);
  useTheme();
  useBackendEvents();
  useMainEffects();
  const tourShown = useRef(false);
  useFulltextIndexer();

  useEffect(() => {
    useHub
      .getState()
      .boot()
      .finally(() =>
        backend()
          .appReady()
          .catch(() => {}),
      );
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement;
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        useUi.getState().setPalette(!useUi.getState().paletteOpen);
      } else if (e.ctrlKey && !e.altKey && (e.code === "Backslash" || e.key === "\\" || e.code === "IntlBackslash")) {
        e.preventDefault();
        useUi.getState().toggleSidebar();
      } else if (e.ctrlKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setQuickOpen(true);
      } else if (e.key === "?" && !typing && !(e.target instanceof HTMLElement && e.target.isContentEditable) && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        useUi.getState().setShortcuts(true);
      } else if (e.key === "Escape" && useUi.getState().editor && !typing) {
        openEditor(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openEditor]);

  if (status === "ready" && !tourShown.current && !tourDone()) {
    tourShown.current = true;
    queueMicrotask(() => useUi.getState().setTour(true));
  }
  if (status === "booting")
    return (
      <div className="flex h-full items-center justify-center text-muted">
        <Loader2 className="animate-spin" />
      </div>
    );
  if (status === "setup") return <SetupScreen />;
  if (status === "locked") return <LockedScreen />;
  if (status === "sealed") return <UnlockScreen />;
  if (status === "error")
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
        <AlertTriangle className="text-danger" />
        <div className="font-medium">Impossibile avviare Personal Hub</div>
        <div className="max-w-lg text-[13px] text-muted">{error}</div>
        <button
          type="button"
          className="mt-2 text-accent hover:underline"
          onClick={() => useHub.setState({ status: "setup" })}
        >
          Scegli la cartella dei dati
        </button>
      </div>
    );

  return (
    <div className="app-bg flex h-full">
      <Sidebar />
      <main className="relative my-2 mr-2 flex min-w-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-line bg-bg/60 shadow-[0_1px_2px_rgba(0,0,0,.04),0_12px_40px_-20px_rgba(0,0,0,.18)]">
        {!backend().isDesktop && (
          <div className="bg-warn-soft px-4 py-1 text-center text-[11.5px] text-warn">
            Anteprima nel browser: i dati restano in questo browser. Nell'app
            desktop vengono salvati come file nella cartella scelta.
          </div>
        )}
        {lockTaken && (
          <div className="flex items-center gap-2 bg-danger-soft px-4 py-1.5 text-[12.5px] text-danger">
            <AlertTriangle size={14} /> La cartella dati è stata aperta anche su{" "}
            {lockTaken.host}. Chiudi l'app su uno dei due PC per evitare
            conflitti.
            <button
              type="button"
              className="ml-auto"
              onClick={() => useHub.setState({ lockTaken: null })}
              aria-label="Chiudi avviso"
            >
              <X size={14} />
            </button>
          </div>
        )}
        {page === "tasks" && <EncryptionPrompt />}
        <div className="min-h-0 flex-1">
          <Page />
        </div>
      </main>
      {editor?.collection === "tasks" && (
        <aside
          key={editor.id}
          className="anim-slide my-2 mr-2 w-[440px] shrink-0 overflow-hidden rounded-[22px] border border-line bg-panel shadow-[0_12px_40px_-16px_rgba(0,0,0,.25)]"
        >
          <TaskEditor id={editor.id} />
        </aside>
      )}
      <QuickAddModal open={quickOpen} onClose={() => setQuickOpen(false)} />
      <Overlays />
    </div>
  );
}

function ShortcutsMount() {
  const open = useUi((s) => s.shortcutsOpen);
  const set = useUi((s) => s.setShortcuts);
  return <ShortcutsSheet open={open} onClose={() => set(false)} />;
}

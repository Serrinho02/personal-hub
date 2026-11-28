import { Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { QuickAdd } from "../components/QuickAdd";
import { Kbd } from "../components/ui";
import { useBackendEvents, useTheme } from "../effects";
import { backend } from "../lib/backend";
import { useHub } from "../store/hub";

export function CaptureApp() {
  useTheme();
  useBackendEvents();
  const status = useHub((s) => s.status);
  const [key, setKey] = useState(0);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    useHub.getState().boot();
    const shown = backend().on("hub://shown", () => {
      setSaved(null);
      setKey((k) => k + 1);
      if (useHub.getState().status !== "ready") useHub.getState().boot();
    });
    const reloaded = backend().on("hub://reloaded", () => useHub.getState().reload().catch(() => {}));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && backend().windowHide("capture");
    window.addEventListener("keydown", esc);
    return () => {
      shown.then((u) => u());
      reloaded.then((u) => u());
      window.removeEventListener("keydown", esc);
    };
  }, []);
  return (
    <div className="flex h-full flex-col overflow-hidden bg-panel p-4">
      <div data-tauri-drag-region className="mb-3 flex items-center gap-2 text-[13px] font-semibold">
        <Zap size={15} className="text-accent" /> Cattura rapida
        <span className="ml-auto text-[11px] font-normal text-faint">
          <Kbd>Esc</Kbd> chiudi
        </span>
      </div>
      {status !== "ready" ? (
        <div className="text-[12.5px] text-muted">Apri Personal Hub e scegli la cartella dei dati per iniziare.</div>
      ) : saved ? (
        <div className="anim-fade flex flex-1 items-center justify-center text-[14px] font-medium text-ok">✓ {saved}</div>
      ) : (
        <QuickAdd
          key={key}
          autoFocus
          big
          source="capture"
          onCreated={(kind) => {
            setSaved(kind === "task" ? "Attività salvata" : "Salvato nell'Inbox");
            setTimeout(() => backend().windowHide("capture"), 700);
          }}
        />
      )}
      <p className="mt-auto pt-3 text-[11.5px] leading-relaxed text-muted">
        Scrivi in italiano: «Inviare offerta a Pietro venerdì alle 10 #OOBM !alta». Con una data diventa un'attività, altrimenti va nell'Inbox. <Kbd>Ctrl</Kbd>+<Kbd>Invio</Kbd> forza attività.
      </p>
    </div>
  );
}

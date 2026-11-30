import clsx from "clsx";
import { ListChecks, Lock, StickyNote, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { QuickAdd } from "../components/QuickAdd";
import { Kbd } from "../components/ui";
import { useBackendEvents, useTheme } from "../effects";
import { backend } from "../lib/backend";
import { useHub } from "../store/hub";
import { appendToNotepad } from "../store/notepad";

type Mode = "task" | "note";

/** Cattura rapida (Ctrl+Alt+Spazio): un'attività oppure un appunto nel blocco. Tab cambia modalità. */
export function CaptureApp() {
  useTheme();
  useBackendEvents();
  const status = useHub((s) => s.status);
  const [key, setKey] = useState(0);
  const [mode, setMode] = useState<Mode>("task");
  const [saved, setSaved] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const noteRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    useHub.getState().boot();
    const shown = backend().on("hub://shown", () => {
      setSaved(null);
      setNote("");
      setKey((k) => k + 1);
      if (useHub.getState().status !== "ready") useHub.getState().boot();
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") backend().windowHide("capture");
      if (e.key === "Tab") {
        e.preventDefault();
        setMode((m) => (m === "task" ? "note" : "task"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      shown.then((u) => u());
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  useEffect(() => {
    if (mode === "note") setTimeout(() => noteRef.current?.focus(), 0);
  }, [mode, key]);
  const done = (msg: string) => {
    setSaved(msg);
    setTimeout(() => backend().windowHide("capture"), 650);
  };
  const saveNote = async () => {
    if (!note.trim()) return;
    if (await appendToNotepad(note)) done("Appunto salvato nel blocco");
  };
  return (
    <div className="flex h-full flex-col overflow-hidden bg-panel p-4">
      <div data-tauri-drag-region className="mb-3 flex items-center gap-2">
        <Zap size={15} className="pointer-events-none text-accent" />
        <div className="flex gap-1 rounded-xl bg-panel-2 p-0.5">
          {(
            [
              ["task", "Attività", <ListChecks key="t" size={13} />],
              ["note", "Appunto", <StickyNote key="n" size={13} />],
            ] as const
          ).map(([m, label, icon]) => (
            <button key={m} type="button" onClick={() => setMode(m)} className={clsx("flex h-7 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium", mode === m ? "bg-panel text-text shadow-sm" : "text-muted hover:text-text")}>
              {icon}
              {label}
            </button>
          ))}
        </div>
        <span data-tauri-drag-region className="ml-auto text-[11px] text-faint">
          <Kbd>Tab</Kbd> cambia · <Kbd>Esc</Kbd> chiudi
        </span>
      </div>
      {status === "sealed" ? (
        <button type="button" onClick={() => (backend().windowShow("main"), backend().windowHide("capture"))} className="flex flex-1 items-center justify-center gap-2 text-[13px] text-muted hover:text-text">
          <Lock size={15} /> Personal Hub è bloccato: apri l'app per sbloccarlo
        </button>
      ) : status !== "ready" ? (
        <div className="text-[12.5px] text-muted">Apri Personal Hub e scegli la cartella dei dati per iniziare.</div>
      ) : saved ? (
        <div className="anim-fade flex flex-1 items-center justify-center text-[14px] font-medium text-ok">✓ {saved}</div>
      ) : mode === "task" ? (
        <>
          <QuickAdd key={key} autoFocus big onCreated={() => done("Attività salvata")} />
          <p className="mt-auto pt-3 text-[11.5px] leading-relaxed text-muted">Es. «Inviare offerta a Pietro venerdì alle 10 #OBM !alta». Invio per salvare.</p>
        </>
      ) : (
        <>
          <textarea
            ref={noteRef}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                saveNote();
              }
            }}
            placeholder="Scrivi un appunto…"
            className="hero-input min-h-0 flex-1 resize-none rounded-2xl p-4 text-[15px] outline-none placeholder:text-faint"
          />
          <p className="pt-3 text-[11.5px] text-muted">Invio salva in fondo al Blocco appunti · Maiusc+Invio va a capo</p>
        </>
      )}
    </div>
  );
}

/** Sequenza di tasti personale (salvata solo su questo PC). */
import { useState } from "react";

const SEQ_KEY = "ph-seq";
const MODIFIERS = new Set([
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "AltGraph",
  "CapsLock",
  "Dead",
  "Unidentified",
]);
export const DEFAULT_SEQUENCE = [
  "ArrowUp",
  "ArrowUp",
  "ArrowDown",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowLeft",
  "ArrowRight",
  "b",
  "a",
];

/** Tasto normalizzato per la sequenza: «ArrowUp», «b», «Ctrl+Alt+k»… */
export function keyId(
  e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey">,
): string | null {
  if (MODIFIERS.has(e.key)) return null;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  return `${e.ctrlKey ? "Ctrl+" : ""}${e.altKey ? "Alt+" : ""}${e.metaKey ? "Win+" : ""}${k}`;
}

const ARROWS: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  " ": "Spazio",
  Enter: "Invio",
  Escape: "Esc",
  Backspace: "⌫",
  Tab: "Tab",
};
export const keyLabel = (k: string) =>
  k
    .split("+")
    .map((p) => ARROWS[p] ?? (p.length === 1 ? p.toUpperCase() : p))
    .join("+");

export function loadSequence(): string[] {
  try {
    const s = JSON.parse(localStorage.getItem(SEQ_KEY) ?? "null");
    if (
      Array.isArray(s) &&
      s.length >= 4 &&
      s.every((x) => typeof x === "string")
    )
      return s;
  } catch {
    /* sequenza predefinita */
  }
  return DEFAULT_SEQUENCE;
}

export function saveSequence(seq: string[] | null) {
  try {
    if (seq) localStorage.setItem(SEQ_KEY, JSON.stringify(seq));
    else localStorage.removeItem(SEQ_KEY);
  } catch {
    /* solo locale */
  }
}

/** Mostra la sequenza attuale e permette di registrarne una nuova. */
export function SequenceEditor({ compact }: { compact?: boolean }) {
  const [recording, setRecording] = useState<string[] | null>(null);
  const [seq, setSeq] = useState(loadSequence);
  if (recording)
    return (
      <div
        data-ka-recorder
        tabIndex={0}
        role="textbox"
        aria-label="Registra la sequenza"
        ref={(el) => el?.focus()}
        onKeyDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "Escape") return setRecording(null);
          if (e.key === "Enter" && !e.ctrlKey && !e.altKey) {
            if (recording.length >= 4) {
              saveSequence(recording);
              setSeq(recording);
              setRecording(null);
            }
            return;
          }
          const id = keyId(e.nativeEvent);
          if (id) setRecording([...recording, id].slice(0, 16));
        }}
        className="max-w-md rounded-lg border-2 border-dashed border-accent bg-panel p-2 outline-none"
      >
        <div className="min-h-6 font-mono text-[12.5px]">
          {recording.length ? (
            recording.map(keyLabel).join(" ")
          ) : (
            <span className="text-faint">Premi i tasti…</span>
          )}
        </div>
        <div className="mt-1 text-[10.5px] text-faint">
          Almeno 4 tasti · Invio per salvare · Esc per annullare
        </div>
      </div>
    );
  return (
    <div className={compact ? "" : "flex flex-wrap items-center gap-2"}>
      <div
        className={
          compact
            ? "font-mono text-[12.5px]"
            : "rounded-md border border-line bg-panel-2 px-2.5 py-1 font-mono text-[12.5px]"
        }
        aria-label="Sequenza attuale"
      >
        {seq.map(keyLabel).join(" ")}
      </div>
      <div className={compact ? "mt-1.5 flex gap-1.5" : "flex gap-1.5"}>
        <button
          type="button"
          onClick={() => setRecording([])}
          className="rounded-md border border-line px-2 py-0.5 text-[11.5px] hover:bg-hover"
        >
          Cambia
        </button>
        {seq.join() !== DEFAULT_SEQUENCE.join() && (
          <button
            type="button"
            onClick={() => {
              saveSequence(null);
              setSeq(DEFAULT_SEQUENCE);
            }}
            className="rounded-md px-2 py-0.5 text-[11.5px] text-muted hover:bg-hover"
          >
            Ripristina
          </button>
        )}
      </div>
    </div>
  );
}

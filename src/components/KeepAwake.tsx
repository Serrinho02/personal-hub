/**
 * Pannello nascosto «Keep awake»: nessuna voce di menu, si apre solo digitando una sequenza di tasti.
 * Impostazioni e sequenza restano in questo PC (localStorage), mai nella cartella dati sincronizzata.
 */
import clsx from "clsx";
import {
  Clock,
  Coffee,
  Infinity as InfinityIcon,
  Keyboard,
  Pause,
  Play,
  Square,
  Timer,
  X,
  Cpu,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  backend,
  type KeepAwakeConfig,
  type KeepAwakeStatus,
} from "../lib/backend";
import { keyId, loadSequence, SequenceEditor } from "./KeySequence";

const CFG_KEY = "ph-local-opts";
const DEFAULT_CONFIG: KeepAwakeConfig = {
  mode: "infinite",
  minutes: 60,
  until: "18:00",
  process: "",
  startAt: null,
  display: true,
  presence: true,
  mouse: false,
  tick: 15,
};

/** Ascolta la sequenza segreta ovunque nella finestra principale. */
export function useSecretSequence(onMatch: () => void) {
  const cb = useRef(onMatch);
  cb.current = onMatch;
  useEffect(() => {
    let buf: string[] = [];
    let last = 0;
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("[data-ka-recorder]"))
        return;
      const id = keyId(e);
      if (!id) return;
      const now = Date.now();
      if (now - last > 1500) buf = [];
      last = now;
      const seq = loadSequence();
      buf = [...buf, id].slice(-seq.length);
      if (buf.length === seq.length && buf.every((k, i) => k === seq[i])) {
        buf = [];
        e.preventDefault();
        e.stopPropagation();
        cb.current();
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, []);
}

function loadConfig(): KeepAwakeConfig {
  try {
    return {
      ...DEFAULT_CONFIG,
      ...JSON.parse(localStorage.getItem(CFG_KEY) ?? "{}"),
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

const fmt = (secs: number) => {
  const s = Math.max(0, Math.round(secs));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const hhmm = (ms?: number | null) =>
  ms
    ? new Date(ms).toLocaleTimeString("it-IT", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

function Check({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 py-1">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
      />
      <span>
        <span className="text-[13px]">{label}</span>
        {hint && <span className="block text-[11.5px] text-faint">{hint}</span>}
      </span>
    </label>
  );
}

/** Avvii con un clic: fino alla pausa pranzo e fino a fine giornata. */
const PRESETS = ["13:00", "18:00"];

/** Stato attuale (per il pallino accanto al logo): aggiornato ogni pochi secondi. */
export function useKeepAwakeActive(): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const poll = () =>
      backend()
        .keepAwake("status")
        .then((s) => alive && setOn(s.state === "running"))
        .catch(() => alive && setOn(false));
    poll();
    const t = window.setInterval(poll, 4000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);
  return on;
}

const MODES: { id: KeepAwakeConfig["mode"]; label: string; icon: ReactNode }[] =
  [
    { id: "infinite", label: "Infinito", icon: <InfinityIcon size={16} /> },
    { id: "minutes", label: "Durata", icon: <Timer size={16} /> },
    { id: "until", label: "Fino alle", icon: <Clock size={16} /> },
    { id: "process", label: "Processo", icon: <Cpu size={16} /> },
  ];

export function KeepAwakePanel({ onClose }: { onClose: () => void }) {
  const [cfg, setCfgState] = useState<KeepAwakeConfig>(loadConfig);
  const [scheduled, setScheduled] = useState(!!cfg.startAt);
  const [startAt, setStartAt] = useState(cfg.startAt || "09:00");
  const [st, setSt] = useState<KeepAwakeStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [, force] = useState(0);
  const logRef = useRef<HTMLDivElement>(null);

  const setCfg = (patch: Partial<KeepAwakeConfig>) => {
    const next = { ...cfg, ...patch };
    setCfgState(next);
    try {
      localStorage.setItem(CFG_KEY, JSON.stringify(next));
    } catch {
      /* solo locale */
    }
  };

  const act = async (
    action: "start" | "pause" | "resume" | "stop" | "status",
    override?: Partial<KeepAwakeConfig>,
  ) => {
    try {
      setErr(null);
      const full = { ...cfg, startAt: scheduled ? startAt : null, ...override };
      if (action === "start") setCfg({ startAt: full.startAt, ...override });
      setSt(
        await backend().keepAwake(
          action,
          action === "start" ? full : undefined,
        ),
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    act("status");
    const t = window.setInterval(() => {
      force((x) => x + 1);
      act("status");
    }, 1000);
    return () => window.clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("[data-ka-recorder]"))
        return;
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [onClose]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [st?.log.length]);

  const state = st?.state ?? "idle";
  const now = Date.now();
  const big =
    state === "waiting" && st?.startsAt
      ? `Avvio tra ${fmt((st.startsAt - now) / 1000)}`
      : state === "running" && st?.endsAt
        ? fmt((st.endsAt - now) / 1000)
        : state === "running"
          ? st?.mode === "process"
            ? `Finché «${st.process}» è aperto`
            : "Attivo"
          : state === "paused"
            ? st?.remaining != null
              ? `${fmt(st.remaining)} · in pausa`
              : "In pausa"
            : "Pronto";
  const busy = state !== "idle";

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-6 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label="Keep awake"
        className="anim-fade flex max-h-full w-[760px] max-w-full flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-line px-5 py-3">
          <Coffee size={16} className="text-accent" />
          <div className="flex-1 text-[14px] font-semibold">Keep awake</div>
          <span
            className={clsx(
              "rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold",
              state === "running"
                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : state === "waiting" || state === "paused"
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  : "bg-panel-2 text-muted",
            )}
          >
            ●{" "}
            {
              {
                idle: "Inattivo",
                waiting: "In attesa",
                running: "Attivo",
                paused: "Sospeso",
              }[state]
            }
          </span>
          <button
            type="button"
            aria-label="Chiudi"
            title="Chiudi (Esc)"
            onClick={onClose}
            className="ml-1 flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-text"
          >
            <X size={15} />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-0 overflow-y-auto md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="flex flex-col gap-4 p-5">
            <div>
              <div
                className="font-mono text-[34px] font-bold leading-none tracking-tight"
                aria-live="polite"
              >
                {big}
              </div>
              <div className="mt-1.5 text-[12px] text-muted">
                {state === "running" && st?.endsAt
                  ? `fino alle ${hhmm(st.endsAt)}`
                  : state === "waiting"
                    ? `alle ${hhmm(st?.startsAt)}`
                    : state === "running" && st?.startedAt
                      ? `dalle ${hhmm(st.startedAt)}`
                      : "Impedisce la sospensione del PC e lo spegnimento dello schermo."}
              </div>
            </div>

            {!busy && (
              <div className="flex flex-wrap items-center gap-2" aria-label="Avvio rapido">
                <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-faint">Avvio rapido</span>
                {PRESETS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => (setScheduled(false), act("start", { mode: "until", until: t, startAt: null }))}
                    className="flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-[12.5px] font-medium hover:border-accent hover:bg-accent-soft hover:text-accent"
                  >
                    <Play size={12} /> Fino alle {t}
                  </button>
                ))}
              </div>
            )}

            <fieldset
              disabled={busy}
              className="flex flex-col gap-3 disabled:opacity-60"
            >
              <div
                role="radiogroup"
                aria-label="Modalità"
                className="grid grid-cols-4 gap-1.5"
              >
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={cfg.mode === m.id}
                    onClick={() => setCfg({ mode: m.id })}
                    className={clsx(
                      "flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-[12.5px] font-medium",
                      cfg.mode === m.id
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-line hover:bg-hover",
                    )}
                  >
                    {m.icon}
                    {m.label}
                  </button>
                ))}
              </div>
              {cfg.mode === "minutes" && (
                <label className="flex items-center gap-2 text-[13px]">
                  Per
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={cfg.minutes}
                    onChange={(e) =>
                      setCfg({
                        minutes: Math.max(
                          1,
                          Math.min(1440, Number(e.target.value) || 1),
                        ),
                      })
                    }
                    aria-label="Minuti"
                    className="h-8 w-20 rounded-md border border-line bg-panel px-2 font-mono outline-none focus:border-accent"
                  />
                  minuti
                  <span className="ml-1 flex gap-1">
                    {[30, 60, 120, 240].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setCfg({ minutes: m })}
                        className="rounded-md border border-line px-1.5 py-0.5 text-[11.5px] text-muted hover:bg-hover"
                      >
                        {m < 60 ? `${m}m` : `${m / 60}h`}
                      </button>
                    ))}
                  </span>
                </label>
              )}
              {cfg.mode === "until" && (
                <label className="flex items-center gap-2 text-[13px]">
                  Fino alle
                  <input
                    type="time"
                    value={cfg.until}
                    onChange={(e) => setCfg({ until: e.target.value })}
                    aria-label="Fino alle ore"
                    className="h-8 rounded-md border border-line bg-panel px-2 font-mono outline-none focus:border-accent"
                  />
                </label>
              )}
              {cfg.mode === "process" && (
                <label className="flex flex-col gap-1 text-[13px]">
                  Resta attivo finché è aperto il processo
                  <input
                    value={cfg.process}
                    onChange={(e) => setCfg({ process: e.target.value })}
                    placeholder="es. ms-teams.exe, webex.exe, robocopy.exe"
                    aria-label="Processo"
                    className="h-8 rounded-md border border-line bg-panel px-2 font-mono outline-none focus:border-accent"
                    spellCheck={false}
                  />
                </label>
              )}
              <div className="flex items-center gap-2 text-[13px]">
                <input
                  id="ka-sched"
                  type="checkbox"
                  checked={scheduled}
                  onChange={(e) => setScheduled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <label htmlFor="ka-sched">Avvia alle ore</label>
                <input
                  type="time"
                  value={startAt}
                  disabled={!scheduled}
                  onChange={(e) => setStartAt(e.target.value)}
                  aria-label="Avvia alle ore"
                  className="h-8 rounded-md border border-line bg-panel px-2 font-mono outline-none focus:border-accent disabled:opacity-50"
                />
              </div>
            </fieldset>

            {err && (
              <div className="rounded-lg bg-red-500/10 px-3 py-2 text-[12.5px] text-red-700 dark:text-red-400">
                {err}
              </div>
            )}

            <div className="flex gap-2">
              {state === "idle" && (
                <button
                  type="button"
                  onClick={() => act("start")}
                  className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-[14px] font-semibold text-white hover:bg-emerald-700"
                >
                  <Play size={16} /> {scheduled ? "Programma" : "Avvia"}
                </button>
              )}
              {state === "running" && (
                <button
                  type="button"
                  onClick={() => act("pause")}
                  className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-[14px] font-semibold text-white hover:opacity-90"
                >
                  <Pause size={16} /> Sospendi
                </button>
              )}
              {state === "paused" && (
                <button
                  type="button"
                  onClick={() => act("resume")}
                  className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-[14px] font-semibold text-white hover:bg-emerald-700"
                >
                  <Play size={16} /> Riprendi
                </button>
              )}
              {busy && (
                <button
                  type="button"
                  onClick={() => act("stop")}
                  className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 text-[14px] font-semibold text-white hover:bg-red-700"
                >
                  <Square size={14} />{" "}
                  {state === "waiting" ? "Annulla" : "Ferma"}
                </button>
              )}
            </div>

            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-faint">
                Registro
              </div>
              <div
                ref={logRef}
                className="h-28 overflow-y-auto rounded-lg bg-panel-2 px-3 py-2 font-mono text-[11.5px] leading-relaxed text-muted"
              >
                {st?.log.length ? (
                  st.log.map((l, i) => <div key={i}>{l}</div>)
                ) : (
                  <div className="text-faint">Nessun evento.</div>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-line bg-panel-2/50 p-5 md:border-l md:border-t-0">
            <fieldset disabled={busy} className="disabled:opacity-60">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-faint">
                Opzioni
              </div>
              <Check
                checked={cfg.display}
                onChange={(v) => setCfg({ display: v })}
                label="Schermo sempre acceso"
                hint="Altrimenti resta sveglio solo il sistema"
              />
              <Check
                checked={cfg.presence}
                onChange={(v) => setCfg({ presence: v })}
                label="Simula presenza"
                hint="Preme e rilascia Maiusc a ogni rinnovo: lo stato non va su «Assente»"
              />
              <Check
                checked={cfg.mouse}
                onChange={(v) => setCfg({ mouse: v })}
                label="Micro-movimento del mouse"
                hint="1 pixel avanti e indietro"
              />
              <label className="mt-2 flex items-center gap-2 text-[13px]">
                Rinnovo ogni
                <input
                  type="number"
                  min={5}
                  max={600}
                  value={cfg.tick}
                  onChange={(e) =>
                    setCfg({
                      tick: Math.max(
                        5,
                        Math.min(600, Number(e.target.value) || 15),
                      ),
                    })
                  }
                  aria-label="Intervallo di rinnovo in secondi"
                  className="h-8 w-16 rounded-md border border-line bg-panel px-2 font-mono outline-none focus:border-accent"
                />
                s
              </label>
            </fieldset>

            <div className="mt-auto border-t border-line pt-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-faint">
                <Keyboard size={12} /> Sequenza di accesso
              </div>
              <SequenceEditor compact />
              <div className="mt-2 text-[10.5px] leading-snug text-faint">
                Nessuna voce nei menu. Impostazioni salvate solo su questo PC,
                non nella cartella dati.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

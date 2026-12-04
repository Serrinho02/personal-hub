import clsx from "clsx";
import { ArrowLeft, ArrowRight, BrickWall, CalendarClock, Check, CheckCircle2, Cloud, Columns3, EthernetPort, FileText, FolderTree, Keyboard, Link2, Lock, Mail, Network, Search, Sparkles, Waypoints, X, Zap } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useUi } from "../store/ui";

export const TOUR_KEY = "ph-tour-done";

export function tourDone(): boolean {
  try {
    return localStorage.getItem(TOUR_KEY) === "1";
  } catch {
    return true;
  }
}
function markDone() {
  try {
    localStorage.setItem(TOUR_KEY, "1");
  } catch {
    /* preferenza solo locale */
  }
}

/* ------------------------------------------------------------------ illustrazioni */

const Chip = ({ children, tone = "accent" }: { children: ReactNode; tone?: "accent" | "red" | "amber" | "cyan" | "green" }) => (
  <span
    className={clsx(
      "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
      tone === "accent" && "bg-accent-soft text-accent",
      tone === "red" && "bg-red-500/12 text-red-600",
      tone === "amber" && "bg-amber-500/15 text-amber-700",
      tone === "cyan" && "bg-cyan-500/12 text-cyan-700",
      tone === "green" && "bg-emerald-500/12 text-emerald-700",
    )}
  >
    {children}
  </span>
);
const Frame = ({ children, className }: { children: ReactNode; className?: string }) => <div className={clsx("rounded-xl border border-line bg-panel p-3 shadow-[0_10px_30px_-18px_rgba(0,0,0,.35)]", className)}>{children}</div>;

function ArtWelcome() {
  return (
    <div className="relative flex h-full items-center justify-center">
      <div className="grad flex h-24 w-24 items-center justify-center rounded-[28px] text-white shadow-[0_18px_40px_-14px_var(--accent)]">
        <CheckCircle2 size={48} strokeWidth={2.2} />
      </div>
      {[
        { i: <CalendarClock size={16} />, c: "left-[14%] top-[18%]" },
        { i: <FileText size={16} />, c: "right-[14%] top-[22%]" },
        { i: <Network size={16} />, c: "left-[20%] bottom-[16%]" },
        { i: <EthernetPort size={16} />, c: "right-[18%] bottom-[18%]" },
      ].map((x, k) => (
        <span key={k} className={clsx("absolute flex h-10 w-10 items-center justify-center rounded-2xl border border-line bg-panel text-accent shadow-sm", x.c)}>
          {x.i}
        </span>
      ))}
    </div>
  );
}

function ArtTasks() {
  return (
    <div className="flex h-full flex-col justify-center gap-2.5 px-6">
      <Frame>
        <div className="text-[12.5px] text-muted">Scrivi come parli…</div>
        <div className="mt-1 text-[14px] font-medium">
          Chiamare il fornitore <Chip tone="cyan">domani 15:00</Chip> <Chip tone="red">!urgente</Chip> <Chip>#OOBM</Chip>
        </div>
      </Frame>
      <div className="grid grid-cols-3 gap-2">
        {[
          ["Oggi", "var(--accent)", 3],
          ["Domani", "#0ea5e9", 2],
          ["Più avanti", "#8b5cf6", 2],
        ].map(([t, c, n]) => (
          <Frame key={t as string} className="p-2">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold">
              <span className="h-2 w-2 rounded-full" style={{ background: c as string }} />
              {t}
            </div>
            {Array.from({ length: n as number }, (_, i) => (
              <div key={i} className="mb-1 h-5 rounded-md border border-line bg-panel-2" />
            ))}
          </Frame>
        ))}
      </div>
    </div>
  );
}

function ArtProjects() {
  const Row = ({ d, icon, label, active }: { d: number; icon: ReactNode; label: string; active?: boolean }) => (
    <div className={clsx("flex h-6 items-center gap-1.5 rounded-md text-[12px]", active && "bg-accent-soft font-semibold")} style={{ paddingLeft: 6 + d * 14 }}>
      <span className="text-muted">{icon}</span>
      {label}
    </div>
  );
  return (
    <div className="flex h-full items-center justify-center gap-3 px-6">
      <Frame className="w-[230px]">
        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-faint">Esplora</div>
        <Row d={0} icon={<FolderTree size={12} />} label="Sede Milano" />
        <Row d={1} icon={<FileText size={12} />} label="Piano VLAN" active />
        <Row d={1} icon={<Mail size={12} />} label="Offerta transceiver" />
        <Row d={1} icon={<Network size={12} />} label="Schema rete" />
        <Row d={0} icon={<FolderTree size={12} />} label="Sede Roma" />
        <Row d={0} icon={<Columns3 size={12} />} label="Attività · 7" />
      </Frame>
      <div className="flex flex-col gap-2 text-[12px]">
        <Chip>Sottoprogetti</Chip>
        <Chip tone="cyan">Albero stile Obsidian</Chip>
        <Chip tone="green">Dispositivi del progetto</Chip>
      </div>
    </div>
  );
}

function ArtNotes() {
  return (
    <div className="flex h-full items-center justify-center px-6">
      <Frame className="w-full max-w-[420px]">
        <div className="text-[15px] font-bold">Piano VLAN</div>
        <div className="mt-1.5 text-[12.5px] leading-relaxed">
          Vedi <span className="hub-note-link">Checklist cutover</span> e lo switch <span className="hub-note-link is-device">SW-MI-ACC-01</span>
        </div>
        <div className="mt-2 overflow-hidden rounded-lg border border-line">
          <div className="border-b border-line bg-panel-2 px-2 py-0.5 text-[10.5px] text-muted">FortiOS · 4 righe</div>
          <pre className="hub-code m-0 bg-panel-2 px-2 py-1.5 font-mono text-[11px] leading-snug">
            <span className="hljs-section">config system interface</span>
            {"\n  "}
            <span className="hljs-keyword">set</span> <span className="hljs-attr">ip</span> <span className="hljs-number">10.20.0.1/24</span>
            {"\n"}
            <span className="hljs-keyword">end</span>
          </pre>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Chip tone="red">PDF annotabili</Chip>
          <Chip tone="cyan">Email .eml / .msg</Chip>
          <Chip>Esporta in Word e PDF</Chip>
        </div>
      </Frame>
    </div>
  );
}

function ArtNetwork() {
  return (
    <div className="flex h-full items-center justify-center gap-3 px-6">
      <Frame className="w-[200px]">
        <div className="font-mono text-[13px] font-semibold">10.20.0.0/22</div>
        <div className="mt-1 space-y-0.5 text-[11.5px] text-muted">
          <div>Maschera 255.255.252.0</div>
          <div>Host 1022 · Broadcast .3.255</div>
        </div>
        <div className="mt-2 flex gap-1">
          <Chip>VLSM</Chip>
          <Chip tone="cyan">IPv6</Chip>
        </div>
      </Frame>
      <Frame className="w-[220px] p-2">
        {[
          [<BrickWall key="f" size={12} />, "FW-MI-01", "10.10.0.1"],
          [<EthernetPort key="s" size={12} />, "SW-MI-ACC-01", "10.20.0.11"],
          [<EthernetPort key="t" size={12} />, "SW-MI-ACC-02", "10.20.0.12"],
        ].map(([i, n, ip]) => (
          <div key={n as string} className="flex items-center gap-2 border-b border-line/70 py-1 text-[11.5px] last:border-0">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-accent-soft text-accent">{i}</span>
            <span className="flex-1 font-semibold">{n}</span>
            <span className="font-mono text-muted">{ip}</span>
          </div>
        ))}
      </Frame>
    </div>
  );
}

function ArtSearch() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-8">
      <Frame className="w-full max-w-[400px] p-2">
        <div className="flex items-center gap-2 rounded-lg bg-panel-2 px-2.5 py-1.5 text-[13px]">
          <Search size={14} className="text-muted" /> 10.20.0.11
          <kbd className="ml-auto rounded border border-line bg-panel px-1 text-[10px]">Ctrl K</kbd>
        </div>
        <div className="mt-1.5 flex items-center gap-2 rounded-md bg-accent-soft px-2 py-1 text-[12px]">
          <EthernetPort size={13} className="text-accent" /> SW-MI-ACC-01 <span className="ml-auto text-[11px] text-muted">Dispositivo</span>
        </div>
        <div className="flex items-center gap-2 px-2 py-1 text-[12px]">
          <FileText size={13} className="text-muted" /> Piano VLAN <span className="ml-auto text-[11px] text-muted">Nota</span>
        </div>
      </Frame>
      <div className="flex gap-2">
        <Chip>
          <Zap size={11} /> Cattura rapida da qualsiasi app
        </Chip>
        <Chip tone="cyan">
          <Keyboard size={11} /> «?» per le scorciatoie
        </Chip>
      </div>
    </div>
  );
}

function ArtSafe() {
  return (
    <div className="flex h-full items-center justify-center gap-4">
      {[
        [<Lock key="l" size={22} />, "Cifrati", "con la tua password"],
        [<Cloud key="c" size={22} />, "Tuoi", "cartella locale o OneDrive"],
        [<Sparkles key="s" size={22} />, "Aggiornata", "nuove versioni in automatico"],
      ].map(([i, t, s]) => (
        <Frame key={t as string} className="flex w-[130px] flex-col items-center gap-1.5 py-4 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent">{i}</span>
          <div className="text-[13px] font-semibold">{t}</div>
          <div className="text-[11px] leading-snug text-muted">{s}</div>
        </Frame>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ passi */

const STEPS: { title: string; body: ReactNode; art: () => ReactNode; icon: ReactNode }[] = [
  {
    title: "Benvenuto in Personal Hub",
    icon: <Sparkles size={14} />,
    art: ArtWelcome,
    body: <>Attività, progetti, appunti, diagrammi di rete e strumenti di networking in un'unica app. In un minuto ti mostro le cose principali.</>,
  },
  {
    title: "Attività in linguaggio naturale",
    icon: <CheckCircle2 size={14} />,
    art: ArtTasks,
    body: (
      <>
        Scrivi la frase come ti viene: data, ora, <b>!priorità</b> e <b>#progetto</b> vengono riconosciuti da soli. Guardale come <b>elenco</b> o come <b>bacheca</b> e trascina le schede per ripianificarle.
      </>
    ),
  },
  {
    title: "Progetti e sottoprogetti",
    icon: <FolderTree size={14} />,
    art: ArtProjects,
    body: (
      <>
        Ogni progetto raccoglie attività, appunti, diagrammi e dispositivi, anche in sottoprogetti. L'albero <b>Esplora</b> a sinistra (Ctrl+Maiusc+E) mostra tutto e permette di spostare gli elementi trascinandoli.
      </>
    ),
  },
  {
    title: "Appunti collegati",
    icon: <Link2 size={14} />,
    art: ArtNotes,
    body: (
      <>
        Pagine e cartelle con formattazione come in Word. Scrivi <b>[[</b> per collegare una pagina o un dispositivo, <b>/</b> per i blocchi (anche codice FortiOS, Cisco, Aruba…). Trascina qui PDF ed email: il testo, allegati compresi, finisce nella ricerca.
      </>
    ),
  },
  {
    title: "Rete e inventario",
    icon: <Waypoints size={14} />,
    art: ArtNetwork,
    body: (
      <>
        Calcolatore di subnet, VLSM e IPv6 offline, più l'<b>inventario dei dispositivi</b> con IP, seriali, firmware e sedi, importabile da Excel. Trascina i dispositivi nei diagrammi: nome e IP restano aggiornati.
      </>
    ),
  },
  {
    title: "Trova tutto in un attimo",
    icon: <Search size={14} />,
    art: ArtSearch,
    body: (
      <>
        <b>Ctrl+K</b> cerca ovunque: attività, appunti, dentro i PDF, dispositivi per IP o seriale. La cattura rapida aggiunge un'attività anche con l'app ridotta a icona. Premi <b>?</b> per vedere tutte le scorciatoie.
      </>
    ),
  },
  {
    title: "I tuoi dati restano tuoi",
    icon: <Lock size={14} />,
    art: ArtSafe,
    body: (
      <>
        Tutto è salvato in file sul tuo PC (anche dentro OneDrive per averli su più computer) e può essere cifrato con una password dalle Impostazioni. L'app si aggiorna da sola quando esce una nuova versione.
      </>
    ),
  },
];

/** Tutorial: al primo avvio e dalle Impostazioni. */
export function Tour() {
  const open = useUi((s) => s.tourOpen);
  const setTour = useUi((s) => s.setTour);
  const [i, setI] = useState(0);
  const last = i === STEPS.length - 1;
  const close = () => {
    markDone();
    setTour(false);
    setI(0);
  };
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") (e.stopPropagation(), close());
      else if (e.key === "ArrowRight") setI((x) => Math.min(STEPS.length - 1, x + 1));
      else if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const s = STEPS[i];
  const Art = s.art;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-6 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label="Tutorial" className="anim-fade relative flex w-full max-w-[640px] flex-col overflow-hidden rounded-[22px] border border-line bg-panel shadow-2xl">
        <button type="button" onClick={close} aria-label="Chiudi il tutorial" title="Salta (Esc)" className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full text-faint hover:bg-hover hover:text-text">
          <X size={16} />
        </button>
        <div key={i} className="anim-fade relative h-[250px] bg-[radial-gradient(120%_90%_at_50%_0%,var(--accent-soft),transparent_70%)]">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,var(--line)_1px,transparent_0)] opacity-60 [background-size:18px_18px]" />
          <div className="relative h-full">
            <Art />
          </div>
        </div>
        <div className="px-7 pb-6 pt-5">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-accent">
            {s.icon} Passo {i + 1} di {STEPS.length}
          </div>
          <h2 className="text-[21px] font-bold tracking-tight">{s.title}</h2>
          <p className="mt-2 min-h-[66px] text-[14px] leading-relaxed text-muted [&_b]:font-semibold [&_b]:text-text">{s.body}</p>
          <div className="mt-5 flex items-center gap-3">
            <div className="flex gap-1.5" role="tablist" aria-label="Passi del tutorial">
              {STEPS.map((x, k) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={k === i}
                  aria-label={`Passo ${k + 1}: ${x.title}`}
                  onClick={() => setI(k)}
                  className={clsx("h-2 rounded-full transition-all", k === i ? "w-6 bg-accent" : "w-2 bg-line hover:bg-faint")}
                />
              ))}
            </div>
            <span className="flex-1" />
            {i > 0 ? (
              <button type="button" onClick={() => setI(i - 1)} className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-muted hover:bg-hover hover:text-text">
                <ArrowLeft size={14} /> Indietro
              </button>
            ) : (
              <button type="button" onClick={close} className="flex h-9 items-center rounded-lg px-3 text-[13px] font-medium text-muted hover:bg-hover hover:text-text">
                Salta
              </button>
            )}
            <button type="button" autoFocus onClick={() => (last ? close() : setI(i + 1))} className="grad flex h-9 items-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold text-white shadow-[0_8px_20px_-10px_var(--accent)] hover:brightness-110">
              {last ? (
                <>
                  <Check size={15} /> Inizia
                </>
              ) : (
                <>
                  Avanti <ArrowRight size={14} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

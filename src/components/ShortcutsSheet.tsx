import { Keyboard, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useHub } from "../store/hub";

interface Item {
  keys: string;
  label: string;
}
interface Group {
  title: string;
  items: Item[];
}

/** Scorciatoia globale di Windows nel formato mostrato («Ctrl+Alt+Space» → «Ctrl+Alt+Spazio»). */
const pretty = (accel: string) => accel.replace(/\bSpace\b/, "Spazio").replace(/\bShift\b/, "Maiusc").replace(/\+/g, "+");

function groups(capture: string): Group[] {
  return [
    {
      title: "Ovunque",
      items: [
        { keys: "Ctrl+K", label: "Cerca ovunque (attività, appunti, progetti, dispositivi…)" },
        { keys: "Ctrl+N", label: "Nuova attività" },
        { keys: "Ctrl+\\", label: "Riduci o espandi la barra laterale" },
        { keys: "?", label: "Questa scheda delle scorciatoie" },
        { keys: "Esc", label: "Chiudi finestre e pannelli" },
        { keys: pretty(capture), label: "Cattura rapida, anche con l'app ridotta a icona" },
      ],
    },
    {
      title: "Attività",
      items: [
        { keys: "N  oppure  /", label: "Scrivi una nuova attività" },
        { keys: "Spazio", label: "Completa l'attività selezionata" },
        { keys: "F2", label: "Rinomina l'attività selezionata" },
        { keys: "Canc", label: "Elimina l'attività selezionata" },
        { keys: "!urgente, #progetto, domani 15:00", label: "Priorità, progetto e scadenza mentre scrivi" },
      ],
    },
    {
      title: "Progetti",
      items: [
        { keys: "Ctrl+Maiusc+E", label: "Mostra o nascondi l'albero del progetto" },
        { keys: "↑ ↓ → ←", label: "Muoviti nell'albero, apri e chiudi i rami" },
        { keys: "Invio", label: "Apri l'elemento" },
        { keys: "F2", label: "Rinomina nell'albero" },
        { keys: "Canc", label: "Elimina nell'albero" },
      ],
    },
    {
      title: "Appunti · testo",
      items: [
        { keys: "Ctrl+B / I / U", label: "Grassetto, corsivo, sottolineato" },
        { keys: "Ctrl+Maiusc+L / E / R / J", label: "Allinea a sinistra, centra, a destra, giustifica" },
        { keys: "Ctrl+Maiusc+C", label: "Copia formato (pennello)" },
        { keys: "Ctrl+Maiusc+V", label: "Incolla senza formattazione" },
        { keys: "Ctrl+F", label: "Cerca nella pagina" },
        { keys: "Ctrl+H", label: "Cerca e sostituisci" },
        { keys: "Ctrl+Z / Ctrl+Y", label: "Annulla, ripeti" },
        { keys: "/", label: "Menu dei blocchi (titoli, elenchi, tabelle, codice…)" },
        { keys: "[[", label: "Collega una pagina o un dispositivo" },
        { keys: "Tab / Maiusc+Tab", label: "Aumenta o riduci il rientro negli elenchi" },
      ],
    },
    {
      title: "Appunti · vista",
      items: [
        { keys: "Ctrl+rotellina", label: "Zoom della pagina o del PDF" },
        { keys: "Ctrl++ / Ctrl+- / Ctrl+0", label: "Ingrandisci, riduci, 100%" },
        { keys: "Invio sul titolo", label: "Passa al testo della pagina" },
      ],
    },
    {
      title: "Inventario dispositivi",
      items: [
        { keys: "Clic sulla casella", label: "Seleziona più dispositivi per le azioni di gruppo" },
        { keys: "Maiusc+clic", label: "Seleziona un intervallo" },
        { keys: "Ctrl+clic sulla riga", label: "Aggiungi o togli dalla selezione senza aprire" },
        { keys: "Spazio / Ctrl+A", label: "Seleziona la riga attiva, oppure tutte quelle in elenco" },
        { keys: "Esc", label: "Togli la selezione" },
      ],
    },
    {
      title: "Diagrammi",
      items: [
        { keys: "Ctrl+C / Ctrl+V", label: "Copia e incolla gli elementi" },
        { keys: "Ctrl+D", label: "Duplica" },
        { keys: "Ctrl+A", label: "Seleziona tutto" },
        { keys: "Ctrl+Z / Ctrl+Y", label: "Annulla, ripeti" },
        { keys: "Canc", label: "Elimina la selezione" },
        { keys: "Maiusc+clic", label: "Selezione multipla" },
        { keys: "Trascina sul foglio vuoto", label: "Seleziona più elementi con un riquadro" },
      ],
    },
    {
      title: "PDF e immagini",
      items: [
        { keys: "Ctrl+Z / Ctrl+Y", label: "Annulla, ripeti le annotazioni" },
        { keys: "Canc", label: "Elimina l'annotazione selezionata" },
        { keys: "Ctrl+S", label: "Salva l'immagine modificata" },
      ],
    },
  ];
}

function Keys({ keys }: { keys: string }) {
  // «Ctrl+Maiusc+E» → tasti separati; «N  oppure  /» resta testo
  const parts = keys.split(/(\s+oppure\s+|\s\/\s|,\s)/);
  return (
    <span className="flex flex-wrap items-center justify-end gap-1">
      {parts.map((p, i) =>
        /oppure|^\s\/\s$|^,\s$/.test(p) ? (
          <span key={i} className="text-[11px] text-faint">
            {p.trim() === "/" ? "/" : p.trim().replace(",", "")}
          </span>
        ) : (
          p
            .split("+")
            .filter((x, j, arr) => x || (j > 0 && arr[j - 1] === ""))
            .map((k, j, arr) => (
              <span key={`${i}-${j}`} className="flex items-center gap-1">
                <kbd className="min-w-[22px] rounded-md border border-line border-b-2 bg-panel px-1.5 py-0.5 text-center font-sans text-[11.5px] font-medium text-text">{k || "+"}</kbd>
                {j < arr.length - 1 && <span className="text-[10px] text-faint">+</span>}
              </span>
            ))
        ),
      )}
    </span>
  );
}

/** Scheda delle scorciatoie: si apre con «?» (fuori dai campi di testo) o dalle Impostazioni. */
export function ShortcutsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const capture = useHub((s) => s.settings.shortcut);
  const [q, setQ] = useState("");
  const all = useMemo(() => groups(capture || "Ctrl+Alt+Space"), [capture]);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return all;
    return all.map((g) => ({ ...g, items: g.items.filter((i) => `${i.keys} ${i.label} ${g.title}`.toLowerCase().includes(n)) })).filter((g) => g.items.length);
  }, [all, q]);
  useEffect(() => {
    if (!open) return;
    setQ("");
    const h = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose());
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/35 p-6 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="Scorciatoie da tastiera" className="anim-fade flex max-h-full w-full max-w-[920px] flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl">
        <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <span className="grad flex h-9 w-9 items-center justify-center rounded-xl text-white">
            <Keyboard size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold">Scorciatoie da tastiera</div>
            <div className="text-[12px] text-muted">Premi «?» in qualsiasi momento per riaprirla</div>
          </div>
          <div className="relative w-56">
            <Search size={13} className="absolute left-2.5 top-2.5 text-faint" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca una scorciatoia…" aria-label="Cerca una scorciatoia" className="h-8 w-full rounded-lg border border-line bg-panel-2 pl-7 pr-2 text-[12.5px] outline-none focus:border-accent" />
          </div>
          <button type="button" aria-label="Chiudi" title="Chiudi (Esc)" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-lg text-faint hover:bg-hover hover:text-text">
            <X size={16} />
          </button>
        </div>
        <div className="grid min-h-0 grid-cols-1 gap-x-8 gap-y-5 overflow-y-auto px-6 py-5 md:grid-cols-2">
          {shown.map((g) => (
            <section key={g.title} aria-label={g.title}>
              <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-accent">{g.title}</h3>
              <div className="flex flex-col">
                {g.items.map((i) => (
                  <div key={i.label} className="flex items-center gap-3 border-b border-line/60 py-1.5 last:border-0">
                    <span className="min-w-0 flex-1 text-[13px]">{i.label}</span>
                    <Keys keys={i.keys} />
                  </div>
                ))}
              </div>
            </section>
          ))}
          {shown.length === 0 && <div className="col-span-2 py-8 text-center text-[13px] text-muted">Nessuna scorciatoia trovata.</div>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

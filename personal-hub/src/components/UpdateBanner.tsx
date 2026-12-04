import { Download, Loader2, RefreshCw, Sparkles, X } from "lucide-react";
import { useEffect } from "react";
import { autoUpdateEnabled, useUpdater } from "../lib/updater";
import { backend } from "../lib/backend";

/** Controllo periodico e avviso discreto quando c'è una nuova versione. */
export function UpdateBanner() {
  const { phase, update, progress, dismissed, error, install, dismiss, check } = useUpdater();
  useEffect(() => {
    if (!backend().isDesktop) return;
    const run = () => autoUpdateEnabled() && void check(false);
    const first = window.setTimeout(run, 12_000);
    const every = window.setInterval(run, 6 * 60 * 60 * 1000);
    return () => (window.clearTimeout(first), window.clearInterval(every));
  }, [check]);

  const busy = phase === "downloading" || phase === "installing";
  const show = update && (busy || (phase === "available" && dismissed !== update.version) || (phase === "error" && !!update));
  if (!show || !update) return null;
  return (
    <div role="status" aria-label="Aggiornamento disponibile" className="anim-fade fixed bottom-5 right-5 z-[80] w-[340px] rounded-2xl border border-line bg-panel p-4 shadow-[0_20px_50px_-20px_rgba(0,0,0,.45)]">
      <div className="flex items-start gap-3">
        <span className="grad flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white">
          <Sparkles size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-semibold">Personal Hub {update.version} è disponibile</div>
          <div className="mt-0.5 line-clamp-3 whitespace-pre-line text-[12px] text-muted">{update.notes?.trim() || "Nuove funzioni e correzioni. L'aggiornamento richiede pochi secondi e i tuoi dati restano dove sono."}</div>
        </div>
        {!busy && (
          <button type="button" aria-label="Più tardi" title="Più tardi" onClick={dismiss} className="-mr-1 -mt-1 flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-text">
            <X size={14} />
          </button>
        )}
      </div>
      {busy ? (
        <div className="mt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-panel-2">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.round((phase === "installing" ? 1 : progress) * 100)}%` }} />
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-muted">
            <Loader2 size={12} className="animate-spin" />
            {phase === "installing" ? "Installazione… l'app si riavvia da sola" : `Download ${Math.round(progress * 100)}%`}
          </div>
        </div>
      ) : (
        <>
          {phase === "error" && error && <div className="mt-2 text-[12px] text-danger">{error}</div>}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={dismiss} className="h-8 rounded-lg px-3 text-[12.5px] font-medium text-muted hover:bg-hover hover:text-text">
              Più tardi
            </button>
            <button type="button" onClick={() => void install()} className="grad flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold text-white">
              {phase === "error" ? <RefreshCw size={13} /> : <Download size={13} />} Aggiorna e riavvia
            </button>
          </div>
        </>
      )}
    </div>
  );
}

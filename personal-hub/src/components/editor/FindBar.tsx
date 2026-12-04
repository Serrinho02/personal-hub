/** Barra «Trova e sostituisci» della pagina (Ctrl+F). */
import clsx from "clsx";
import type { Editor } from "@tiptap/core";
import { ChevronDown, ChevronRight, ChevronUp, Replace, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function FindBar({ editor, initial, onClose, focusKey }: { editor: Editor; initial: string; onClose: () => void; focusKey: number }) {
  const [query, setQuery] = useState(initial);
  const [cs, setCs] = useState(false);
  const [replace, setReplace] = useState(false);
  const [rep, setRep] = useState("");
  const [, bump] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  // aggiorna il conteggio quando il testo cambia
  useEffect(() => {
    const h = () => bump((x) => x + 1);
    editor.on("transaction", h);
    return () => {
      editor.off("transaction", h);
    };
  }, [editor]);

  useEffect(() => {
    editor.commands.setSearch(query, cs);
  }, [editor, query, cs]);

  // Ctrl+F di nuovo: riporta il focus e seleziona il testo cercato
  useEffect(() => {
    if (initial) setQuery(initial);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.select();
    });
  }, [focusKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () => () => {
      if (!editor.isDestroyed) editor.commands.clearSearch();
    },
    [editor],
  );

  const s = editor.storage.search;
  const total = s.results.length;
  const close = () => {
    onClose();
    editor.commands.focus();
  };
  const btn = "flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-hover hover:text-text disabled:opacity-30";

  return (
    <div role="search" aria-label="Trova nella pagina" className="glass anim-fade flex w-[380px] flex-col gap-1 rounded-xl border border-line p-1.5 shadow-xl">
      <div className="flex items-center gap-1">
        <button type="button" aria-label={replace ? "Nascondi sostituisci" : "Mostra sostituisci"} title="Sostituisci" onClick={() => setReplace((r) => !r)} className={btn}>
          {replace ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        <div className="relative flex-1">
          <Search size={13} className="absolute left-2 top-2 text-faint" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (e.shiftKey) editor.commands.findPrev();
                else editor.commands.findNext();
                requestAnimationFrame(() => input.current?.focus());
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close();
              }
            }}
            placeholder="Trova nella pagina"
            aria-label="Testo da cercare"
            spellCheck={false}
            className="h-7 w-full rounded-md border border-line bg-panel pl-7 pr-14 text-[13px] outline-none focus:border-accent"
          />
          <span className={clsx("pointer-events-none absolute right-2 top-1.5 text-[11px] tabular-nums", query && !total ? "text-red-600" : "text-faint")} aria-live="polite">
            {query ? (total ? `${s.current + 1} di ${total}` : "0 risultati") : ""}
          </span>
        </div>
        <button type="button" title="Maiuscole/minuscole" aria-label="Distingui maiuscole e minuscole" aria-pressed={cs} onClick={() => setCs((v) => !v)} className={clsx(btn, "text-[11px] font-semibold", cs && "bg-accent-soft text-accent")}>
          Aa
        </button>
        <button type="button" title="Precedente (Maiusc+Invio)" aria-label="Risultato precedente" disabled={!total} onClick={() => editor.commands.findPrev()} className={btn}>
          <ChevronUp size={14} />
        </button>
        <button type="button" title="Successivo (Invio)" aria-label="Risultato successivo" disabled={!total} onClick={() => editor.commands.findNext()} className={btn}>
          <ChevronDown size={14} />
        </button>
        <button type="button" title="Chiudi (Esc)" aria-label="Chiudi la ricerca" onClick={close} className={btn}>
          <X size={14} />
        </button>
      </div>
      {replace && (
        <div className="flex items-center gap-1 pl-8">
          <input
            value={rep}
            onChange={(e) => setRep(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.preventDefault(), editor.commands.replaceCurrent(rep));
              else if (e.key === "Escape") (e.preventDefault(), close());
            }}
            placeholder="Sostituisci con"
            aria-label="Sostituisci con"
            className="h-7 min-w-0 flex-1 rounded-md border border-line bg-panel px-2 text-[13px] outline-none focus:border-accent"
          />
          <button type="button" title="Sostituisci questa occorrenza" aria-label="Sostituisci" disabled={!total} onClick={() => editor.commands.replaceCurrent(rep)} className={btn}>
            <Replace size={14} />
          </button>
          <button type="button" disabled={!total} onClick={() => editor.commands.replaceAll(rep)} className="h-7 shrink-0 rounded px-2 text-[12px] text-muted hover:bg-hover hover:text-text disabled:opacity-30">
            Tutte
          </button>
        </div>
      )}
    </div>
  );
}

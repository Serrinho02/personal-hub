/** Menu del tasto destro nell'editor: taglia, copia, incolla (anche senza formato), formattazione, riquadri, tabelle. */
import clsx from "clsx";
import type { Editor } from "@tiptap/core";
import { Bold, ChevronRight, ClipboardPaste, ClipboardType, Columns2, Copy, Italic, Link2, Paintbrush, RemoveFormatting, Redo2, Rows2, Scissors, SquareMousePointer, Trash2, Underline, Undo2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "../../store/ui";
import { CALLOUTS, type CalloutType } from "./callout";
import { setLink } from "./Toolbar";

export interface MenuPos {
  x: number;
  y: number;
}

/** Incolla dal sistema riusando la gestione dell'editor (HTML, testo, immagini). */
export async function pasteFromClipboard(editor: Editor, plain: boolean) {
  const view = editor.view;
  try {
    if (plain) {
      const text = await navigator.clipboard.readText();
      if (text) view.pasteText(text);
      return;
    }
    const items = await navigator.clipboard.read();
    const dt = new DataTransfer();
    for (const item of items) {
      for (const type of item.types) {
        const blob = await item.getType(type);
        if (type === "text/html" || type === "text/plain") dt.setData(type, await blob.text());
        else if (type.startsWith("image/")) dt.items.add(new File([blob], `immagine.${type.split("/")[1] || "png"}`, { type }));
      }
    }
    view.focus();
    view.dom.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  } catch {
    toast("info", plain ? "Usa Ctrl+Maiusc+V per incollare senza formato" : "Usa Ctrl+V per incollare: il sistema non consente di leggere gli appunti da qui");
  }
}

function Item({ icon, label, keys, onClick, disabled, danger, children }: { icon?: ReactNode; label: string; keys?: string; onClick?: () => void; disabled?: boolean; danger?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const sub = useRef<HTMLDivElement>(null);
  // il sottomenu resta dentro lo schermo: sale se non c'è spazio sotto, va a sinistra se non c'è a destra
  useLayoutEffect(() => {
    const el = sub.current;
    if (!open || !el) return;
    el.style.top = "-5px";
    el.style.left = "100%";
    el.style.right = "";
    const r = el.getBoundingClientRect();
    if (r.bottom > window.innerHeight - 8) el.style.top = `${-5 - (r.bottom - window.innerHeight + 8)}px`;
    if (r.right > window.innerWidth - 8) {
      el.style.left = "";
      el.style.right = "100%";
    }
  }, [open]);
  return (
    <div className="relative" onMouseEnter={() => children && setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        role="menuitem"
        aria-label={label}
        aria-keyshortcuts={keys?.replace("Maiusc", "Shift")}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        className={clsx("flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] disabled:opacity-35", danger ? "text-red-600 hover:bg-red-500/10" : "hover:bg-hover")}
      >
        <span className="flex w-4 shrink-0 justify-center text-muted">{icon}</span>
        <span className="flex-1">{label}</span>
        {keys && <span className="text-[11px] text-faint">{keys}</span>}
        {children && <ChevronRight size={13} className="text-faint" />}
      </button>
      {children && open && (
        <div ref={sub} role="menu" className="absolute z-10 mx-0.5 min-w-[200px] rounded-lg border border-line bg-panel p-1 shadow-xl">
          {children}
        </div>
      )}
    </div>
  );
}

const Sep = () => <div className="my-1 border-t border-line" />;

export function EditorContextMenu({ editor, pos, onClose }: { editor: Editor; pos: MenuPos; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(pos);
  const inTable = editor.isActive("table");
  const callout = editor.isActive("callout") ? (editor.getAttributes("callout").type as CalloutType) : null;

  // tiene il menu dentro lo schermo
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setAt({ x: Math.min(pos.x, window.innerWidth - r.width - 8), y: Math.min(pos.y, window.innerHeight - r.height - 8) });
  }, [pos]);

  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e.type === "mousedown" && ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener("mousedown", close, true);
    window.addEventListener("keydown", close, true);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", close, true);
      window.removeEventListener("keydown", close, true);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };
  const exec = (cmd: "cut" | "copy") => {
    editor.view.focus();
    if (editor.state.selection.empty && (window.getSelection()?.isCollapsed ?? true)) return toast("info", "Seleziona prima del testo");
    if (!document.execCommand(cmd)) toast("info", cmd === "cut" ? "Usa Ctrl+X per tagliare" : "Usa Ctrl+C per copiare");
  };
  const c = () => editor.chain().focus();

  return createPortal(
    <div ref={ref} role="menu" aria-label="Menu dell'editor" className="anim-fade fixed z-[90] min-w-[250px] rounded-lg border border-line bg-panel p-1 shadow-2xl" style={{ left: at.x, top: at.y }} onContextMenu={(e) => e.preventDefault()}>
      <Item icon={<Undo2 size={14} />} label="Annulla" keys="Ctrl+Z" disabled={!editor.can().undo()} onClick={run(() => c().undo().run())} />
      <Item icon={<Redo2 size={14} />} label="Ripeti" keys="Ctrl+Y" disabled={!editor.can().redo()} onClick={run(() => c().redo().run())} />
      <Sep />
      <Item icon={<Scissors size={14} />} label="Taglia" keys="Ctrl+X" onClick={run(() => exec("cut"))} />
      <Item icon={<Copy size={14} />} label="Copia" keys="Ctrl+C" onClick={run(() => exec("copy"))} />
      <Item icon={<ClipboardPaste size={14} />} label="Incolla" keys="Ctrl+V" onClick={run(() => pasteFromClipboard(editor, false))} />
      <Item icon={<ClipboardType size={14} />} label="Incolla senza formattazione" keys="Ctrl+Maiusc+V" onClick={run(() => pasteFromClipboard(editor, true))} />
      <Item icon={<SquareMousePointer size={14} />} label="Seleziona tutto" keys="Ctrl+A" onClick={run(() => c().selectAll().run())} />
      <Sep />
      <Item icon={<Bold size={14} />} label="Grassetto" keys="Ctrl+B" onClick={run(() => c().toggleBold().run())} />
      <Item icon={<Italic size={14} />} label="Corsivo" keys="Ctrl+I" onClick={run(() => c().toggleItalic().run())} />
      <Item icon={<Underline size={14} />} label="Sottolineato" keys="Ctrl+U" onClick={run(() => c().toggleUnderline().run())} />
      <Item icon={<Paintbrush size={14} />} label="Copia formato" keys="Ctrl+Maiusc+C" onClick={run(() => editor.commands.copyFormat(false))} />
      <Item icon={<RemoveFormatting size={14} />} label="Cancella formattazione" onClick={run(() => c().unsetAllMarks().unsetTextAlign().run())} />
      <Item icon={<Link2 size={14} />} label={editor.isActive("link") ? "Rimuovi link" : "Link…"} onClick={run(() => setLink(editor))} />
      <Sep />
      <Item icon={<span className="text-[13px]">💡</span>} label={callout ? "Riquadro" : "Inserisci riquadro"}>
        {(Object.keys(CALLOUTS) as CalloutType[]).map((t) => (
          <Item key={t} icon={<span className="text-[13px]">{CALLOUTS[t].icon}</span>} label={CALLOUTS[t].label} keys={callout === t ? "✓" : undefined} onClick={run(() => c().toggleCallout(t).run())} />
        ))}
        {callout && (
          <>
            <Sep />
            <Item label="Togli il riquadro" onClick={run(() => c().unsetCallout().run())} />
          </>
        )}
      </Item>
      {inTable && (
        <Item icon={<Rows2 size={14} />} label="Tabella">
          <Item icon={<Rows2 size={14} />} label="Riga sopra" onClick={run(() => c().addRowBefore().run())} />
          <Item icon={<Rows2 size={14} />} label="Riga sotto" onClick={run(() => c().addRowAfter().run())} />
          <Item icon={<Columns2 size={14} />} label="Colonna a sinistra" onClick={run(() => c().addColumnBefore().run())} />
          <Item icon={<Columns2 size={14} />} label="Colonna a destra" onClick={run(() => c().addColumnAfter().run())} />
          <Sep />
          <Item icon={<Trash2 size={14} />} label="Elimina riga" danger onClick={run(() => c().deleteRow().run())} />
          <Item icon={<Trash2 size={14} />} label="Elimina colonna" danger onClick={run(() => c().deleteColumn().run())} />
          <Item icon={<Trash2 size={14} />} label="Elimina tabella" danger onClick={run(() => c().deleteTable().run())} />
        </Item>
      )}
    </div>,
    document.body,
  );
}

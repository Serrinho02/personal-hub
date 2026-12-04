/** Barra di formattazione in stile Word: stili, carattere, dimensione, colori, allineamento, elenchi. */
import clsx from "clsx";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  ChevronDown,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Lightbulb,
  Search as SearchIcon,
  Minus,
  Paintbrush,
  MoreHorizontal,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
} from "lucide-react";
import type { ReactNode } from "react";
import { Menu } from "../ui";
import { CALLOUTS, type CalloutType } from "./callout";

export const TEXT_COLORS = ["#111827", "#6b7280", "#dc2626", "#ea580c", "#ca8a04", "#16a34a", "#0891b2", "#2563eb", "#7c3aed", "#db2777", "#92400e", "#0f766e"];
export const HIGHLIGHT_COLORS = ["#fef08a", "#bbf7d0", "#bae6fd", "#fbcfe8", "#fed7aa", "#ddd6fe", "#e5e7eb", "#fecaca"];
const FONTS: { label: string; value: string }[] = [
  { label: "Predefinito", value: "" },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Calibri", value: "Calibri, Carlito, sans-serif" },
  { label: "Segoe UI", value: "'Segoe UI', system-ui, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times New Roman", value: "'Times New Roman', Times, serif" },
  { label: "Consolas", value: "Consolas, 'Cascadia Mono', monospace" },
];
const ALIGNS = [
  { id: "left", label: "Allinea a sinistra", keys: "Ctrl+Maiusc+L", icon: <AlignLeft size={14} /> },
  { id: "center", label: "Centra", keys: "Ctrl+Maiusc+E", icon: <AlignCenter size={14} /> },
  { id: "right", label: "Allinea a destra", keys: "Ctrl+Maiusc+R", icon: <AlignRight size={14} /> },
  { id: "justify", label: "Giustifica", keys: "Ctrl+Maiusc+J", icon: <AlignJustify size={14} /> },
] as const;
const SIZES = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40];

export function TB({ title, active, onClick, children, disabled }: { title: string; active?: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={clsx("flex h-7 min-w-7 shrink-0 items-center justify-center rounded px-1 text-[12px] disabled:opacity-35", active ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-text")}
    >
      {children}
    </button>
  );
}

const Sep = () => <span className="mx-0.5 h-5 w-px shrink-0 bg-line" />;

/** Tavolozza di colori (testo o evidenziatore). */
export function ColorMenu({ editor, kind, current }: { editor: Editor; kind: "text" | "highlight"; current?: string }) {
  const colors = kind === "text" ? TEXT_COLORS : HIGHLIGHT_COLORS;
  const apply = (c?: string) => {
    const ch = editor.chain().focus();
    if (kind === "text") (c ? ch.setColor(c) : ch.unsetColor()).run();
    else (c ? ch.setHighlight({ color: c }) : ch.unsetHighlight()).run();
  };
  const label = kind === "text" ? "Colore del testo" : "Colore evidenziatore";
  return (
    <span className="flex shrink-0 items-center">
      <TB title={label} onClick={() => apply(current ?? (kind === "text" ? "#dc2626" : "#fef08a"))}>
        <span className="flex flex-col items-center leading-none">
          {kind === "text" ? <Baseline size={14} /> : <Highlighter size={14} />}
          <span className="mt-[1px] h-[3px] w-4 rounded-sm" style={{ background: current ?? (kind === "text" ? "#dc2626" : "#fef08a") }} />
        </span>
      </TB>
      <Menu
        width={188}
        trigger={(open) => (
          <button type="button" aria-label={`${label}: scegli`} title={`${label}: scegli`} onMouseDown={(e) => e.preventDefault()} onClick={open} className="flex h-7 w-3.5 items-center justify-center rounded text-faint hover:bg-hover">
            <ChevronDown size={11} />
          </button>
        )}
      >
        {(close) => (
          <div className="p-1.5" onMouseDown={(e) => e.preventDefault()}>
            <div className="grid grid-cols-6 gap-1">
              {colors.map((c) => (
                <button key={c} type="button" title={c} aria-label={`${label} ${c}`} onClick={() => (apply(c), close())} className={clsx("h-6 w-6 rounded-md border border-black/10", current === c && "ring-2 ring-accent ring-offset-1")} style={{ background: c }} />
              ))}
            </div>
            <button type="button" onClick={() => (apply(undefined), close())} className="mt-1.5 w-full rounded px-2 py-1 text-left text-[12px] text-muted hover:bg-hover">
              {kind === "text" ? "Automatico" : "Nessuna evidenziazione"}
            </button>
          </div>
        )}
      </Menu>
    </span>
  );
}

function SelectBox({ value, label, onChange, children, width }: { value: string; label: string; onChange: (v: string) => void; children: ReactNode; width: number }) {
  return (
    <select
      aria-label={label}
      title={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-7 shrink-0 cursor-pointer rounded border border-transparent bg-transparent px-1 text-[12px] text-text outline-none hover:border-line focus:border-accent"
      style={{ width }}
    >
      {children}
    </select>
  );
}

export function setLink(editor: Editor) {
  if (editor.isActive("link")) return editor.chain().focus().unsetLink().run();
  const url = window.prompt("Indirizzo del link", "https://");
  if (url && url !== "https://") editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
}

export const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
export const nextZoom = (z: number, dir: 1 | -1) => (dir > 0 ? (ZOOM_STEPS.find((s) => s > z + 0.001) ?? 2) : ([...ZOOM_STEPS].reverse().find((s) => s < z - 0.001) ?? 0.5));

export function FormatToolbar({ editor, onSearch }: { editor: Editor; onSearch?: () => void }) {
  const st = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      sup: e.isActive("superscript"),
      sub: e.isActive("subscript"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      tasks: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
      align: (["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
      block: e.isActive("heading", { level: 1 }) ? "h1" : e.isActive("heading", { level: 2 }) ? "h2" : e.isActive("heading", { level: 3 }) ? "h3" : e.isActive("codeBlock") ? "code" : "p",
      color: (e.getAttributes("textStyle").color as string | undefined) ?? undefined,
      highlight: (e.getAttributes("highlight").color as string | undefined) ?? undefined,
      font: (e.getAttributes("textStyle").fontFamily as string | undefined) ?? "",
      size: (e.getAttributes("textStyle").fontSize as string | undefined) ?? "",
      painting: !!e.storage.formatPainter?.active,
      callout: e.isActive("callout") ? (e.getAttributes("callout").type as CalloutType) : null,
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      inList: e.isActive("listItem") || e.isActive("taskItem"),
    }),
  });
  if (!st) return null;
  const c = () => editor.chain().focus();
  const listItem = editor.isActive("taskItem") ? "taskItem" : "listItem";

  return (
    <div role="toolbar" aria-label="Formattazione" className="glass sticky top-0 z-10 -mx-3 mb-4 flex flex-wrap items-center gap-0.5 rounded-xl border border-line px-1.5 py-1 shadow-sm">
      {onSearch && (
        <TB title="Trova e sostituisci (Ctrl+F)" onClick={onSearch}>
          <SearchIcon size={14} />
        </TB>
      )}
      <Sep />
      <SelectBox
        label="Stile del paragrafo"
        value={st.block}
        width={106}
        onChange={(v) => {
          if (v === "p") c().setParagraph().run();
          else if (v === "code") c().toggleCodeBlock().run();
          else c().setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 }).run();
        }}
      >
        <option value="p">Testo normale</option>
        <option value="h1">Titolo 1</option>
        <option value="h2">Titolo 2</option>
        <option value="h3">Titolo 3</option>
        <option value="code">Codice</option>
      </SelectBox>
      <SelectBox label="Tipo di carattere" value={FONTS.some((f) => f.value === st.font) ? st.font : ""} width={92} onChange={(v) => (v ? c().setFontFamily(v).run() : c().unsetFontFamily().run())}>
        {FONTS.map((f) => (
          <option key={f.label} value={f.value} style={{ fontFamily: f.value || undefined }}>
            {f.label}
          </option>
        ))}
      </SelectBox>
      <SelectBox label="Dimensione del carattere" value={st.size} width={56} onChange={(v) => (v ? c().setFontSize(v).run() : c().unsetFontSize().run())}>
        <option value="">Auto</option>
        {SIZES.map((s) => (
          <option key={s} value={`${s}px`}>
            {s}
          </option>
        ))}
        {st.size && !SIZES.some((s) => `${s}px` === st.size) && <option value={st.size}>{st.size.replace("px", "")}</option>}
      </SelectBox>
      <Sep />
      <button
        type="button"
        title="Copia formato (Ctrl+Maiusc+C) · doppio clic per applicarlo più volte, Esc per smettere"
        aria-label="Copia formato"
        aria-pressed={st.painting}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (st.painting ? editor.commands.cancelFormat() : editor.commands.copyFormat(false))}
        onDoubleClick={() => editor.commands.copyFormat(true)}
        className={clsx("flex h-7 min-w-7 shrink-0 items-center justify-center rounded px-1", st.painting ? "bg-accent text-white" : "text-muted hover:bg-hover hover:text-text")}
      >
        <Paintbrush size={14} />
      </button>
      <TB title="Grassetto (Ctrl+B)" active={st.bold} onClick={() => c().toggleBold().run()}>
        <Bold size={14} />
      </TB>
      <TB title="Corsivo (Ctrl+I)" active={st.italic} onClick={() => c().toggleItalic().run()}>
        <Italic size={14} />
      </TB>
      <TB title="Sottolineato (Ctrl+U)" active={st.underline} onClick={() => c().toggleUnderline().run()}>
        <Underline size={14} />
      </TB>
      <ColorMenu editor={editor} kind="text" current={st.color} />
      <ColorMenu editor={editor} kind="highlight" current={st.highlight} />
      <Sep />
      <Menu
        width={210}
        trigger={(open) => (
          <TB title="Allineamento" onClick={open}>
            {ALIGNS.find((a) => a.id === st.align)!.icon}
            <ChevronDown size={11} className="text-faint" />
          </TB>
        )}
      >
        {(close) => (
          <div className="p-1" onMouseDown={(e) => e.preventDefault()}>
            {ALIGNS.map((a) => (
              <button key={a.id} type="button" aria-label={a.label} onClick={() => (c().setTextAlign(a.id).run(), close())} className={clsx("flex h-8 w-full items-center gap-2 rounded px-2 text-left text-[12.5px] hover:bg-hover", st.align === a.id && "font-semibold text-accent")}>
                {a.icon}
                <span className="flex-1">{a.label}</span>
                <span className="text-[10.5px] text-faint">{a.keys}</span>
              </button>
            ))}
          </div>
        )}
      </Menu>
      <Sep />
      <TB title="Elenco puntato" active={st.bullet} onClick={() => c().toggleBulletList().run()}>
        <List size={14} />
      </TB>
      <TB title="Elenco numerato" active={st.ordered} onClick={() => c().toggleOrderedList().run()}>
        <ListOrdered size={14} />
      </TB>
      <TB title="Checklist" active={st.tasks} onClick={() => c().toggleTaskList().run()}>
        <ListChecks size={14} />
      </TB>
      <Menu
        width={220}
        trigger={(open) => (
          <TB title="Riquadro: suggerimento, attenzione, nota…" active={!!st.callout} onClick={open}>
            <Lightbulb size={14} />
            <ChevronDown size={11} className="text-faint" />
          </TB>
        )}
      >
        {(close) => (
          <div className="p-1" onMouseDown={(e) => e.preventDefault()}>
            {(Object.keys(CALLOUTS) as CalloutType[]).map((t) => (
              <button key={t} type="button" aria-label={`Riquadro ${CALLOUTS[t].label}`} onClick={() => (c().toggleCallout(t).run(), close())} className={clsx("flex h-8 w-full items-center gap-2 rounded px-2 text-left text-[12.5px] hover:bg-hover", st.callout === t && "font-semibold text-accent")}>
                <span>{CALLOUTS[t].icon}</span>
                <span className="flex-1">{CALLOUTS[t].label}</span>
                <span className="text-[10.5px] text-faint">!{t === "info" ? "nota" : t === "danger" ? "importante" : t === "warning" ? "attenzione" : t === "success" ? "fatto" : "tip"}</span>
              </button>
            ))}
            {st.callout && (
              <button type="button" onClick={() => (c().unsetCallout().run(), close())} className="mt-1 w-full border-t border-line px-2 pt-1.5 text-left text-[12px] text-muted hover:text-text">
                Togli il riquadro
              </button>
            )}
          </div>
        )}
      </Menu>
      <Menu
        width={220}
        align="right"
        trigger={(open) => (
          <TB title="Altri formati" active={st.strike || st.sup || st.sub || st.quote} onClick={open}>
            <MoreHorizontal size={14} />
          </TB>
        )}
      >
        {(close) => (
          <div className="p-1" onMouseDown={(e) => e.preventDefault()}>
            {(
              [
                [st.link ? "Rimuovi link" : "Link…", <Link2 size={14} />, st.link, () => setLink(editor)],
                ["Cancella formattazione", <RemoveFormatting size={14} />, false, () => c().unsetAllMarks().unsetTextAlign().run()],
                ["Barrato", <Strikethrough size={14} />, st.strike, () => c().toggleStrike().run()],
                ["Apice", <Superscript size={14} />, st.sup, () => c().toggleSuperscript().run()],
                ["Pedice", <Subscript size={14} />, st.sub, () => c().toggleSubscript().run()],
                ["Citazione", <Quote size={14} />, st.quote, () => c().toggleBlockquote().run()],
                ["Linea orizzontale", <Minus size={14} />, false, () => c().setHorizontalRule().run()],
                ["Aumenta rientro (Tab)", <IndentIncrease size={14} />, false, () => c().sinkListItem(listItem).run()],
                ["Riduci rientro (Maiusc+Tab)", <IndentDecrease size={14} />, false, () => c().liftListItem(listItem).run()],
              ] as [string, ReactNode, boolean, () => void][]
            ).map(([label, icon, active, run]) => (
              <button key={label} type="button" aria-label={label} onClick={() => (run(), close())} className={clsx("flex h-8 w-full items-center gap-2 rounded px-2 text-left text-[12.5px] hover:bg-hover", active && "font-semibold text-accent")}>
                {icon} {label}
              </button>
            ))}
          </div>
        )}
      </Menu>
    </div>
  );
}

import { Extension, type Editor, type Range } from "@tiptap/core";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import Highlight from "@tiptap/extension-highlight";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import TextAlign from "@tiptap/extension-text-align";
import { Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { ReactNodeViewRenderer, ReactRenderer } from "@tiptap/react";
import { ImageView } from "./ImageView";
import { Callout } from "./callout";
import { FormatPainter } from "./formatPainter";
import { Search } from "./search";
import StarterKit from "@tiptap/starter-kit";
import { HubCodeBlock } from "./codeBlock";
import { NoteLink } from "./noteLink";
import Suggestion from "@tiptap/suggestion";
import { backend } from "../../lib/backend";
import { SlashMenu, type SlashMenuHandle } from "./SlashMenu";

/** Converte l'URL mostrato nel riferimento salvato nel file ("attachments/<id>/<file>"). */
export function toImageRef(src: string | null): string | null {
  if (!src) return src;
  if (src.startsWith("data:") || src.startsWith("attachments/")) return src;
  try {
    const decoded = decodeURIComponent(src).replace(/\\/g, "/");
    const i = decoded.lastIndexOf("/attachments/");
    if (i >= 0) return decoded.slice(i + 1);
  } catch {
    /* URL non decodificabile: lo lasciamo così */
  }
  return src;
}

const dataAttr = (key: string, html: string, parse: (v: string) => unknown = (v) => v) => ({
  default: null,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(`data-${html}`);
    return v == null ? null : parse(v);
  },
  renderHTML: (attrs: Record<string, unknown>) => (attrs[key] == null ? {} : { [`data-${html}`]: String(attrs[key]) }),
});

/**
 * Immagine in stile Word: maniglie per la dimensione, allineamento, bordo, angoli, ombra e
 * modifica (ritaglio, disegno…). Nel file salva il percorso relativo alla cartella dati.
 */
export const HubImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      src: {
        default: null,
        parseHTML: (el: HTMLElement) => toImageRef(el.getAttribute("src")),
        renderHTML: (attrs: Record<string, unknown>) => ({ src: attrs.src ? backend().assetUrl(String(attrs.src)) : null }),
      },
      width: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const w = el.getAttribute("width") ?? el.style.width;
          if (!w) return null;
          return /%$/.test(w) ? w : Number.parseInt(w, 10) || null;
        },
        renderHTML: (attrs: Record<string, unknown>) => (attrs.width == null ? {} : { width: String(attrs.width) }),
      },
      height: { default: null, renderHTML: () => ({}) },
      align: dataAttr("align", "align"),
      border: dataAttr("border", "border"),
      borderColor: dataAttr("borderColor", "border-color"),
      radius: dataAttr("radius", "radius", (v) => Number(v)),
      shadow: dataAttr("shadow", "shadow", (v) => v === "true"),
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
}).configure({ allowBase64: true });

/** Voce di checklist che può essere collegata a un'attività creata dalla nota. */
export const HubTaskItem = TaskItem.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      taskId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-task-id"),
        renderHTML: (attrs: Record<string, unknown>) => (attrs.taskId ? { "data-task-id": attrs.taskId, title: "Collegata a un'attività" } : {}),
      },
    };
  },
}).configure({ nested: true });

export interface SlashItem {
  title: string;
  hint: string;
  icon: string;
  keywords: string;
  run: (editor: Editor, range: Range) => void;
}

export function slashItems(onImage: () => void): SlashItem[] {
  const today = new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return [
    { title: "Testo", hint: "Paragrafo semplice", icon: "¶", keywords: "testo paragrafo text", run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
    { title: "Titolo 1", hint: "Sezione grande", icon: "H1", keywords: "titolo heading h1", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
    { title: "Titolo 2", hint: "Sezione media", icon: "H2", keywords: "titolo heading h2 sottotitolo", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
    { title: "Titolo 3", hint: "Sezione piccola", icon: "H3", keywords: "titolo heading h3", run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
    { title: "Elenco puntato", hint: "Lista semplice", icon: "•", keywords: "elenco lista puntato bullet", run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
    { title: "Elenco numerato", hint: "Lista ordinata", icon: "1.", keywords: "elenco lista numerato ordinato", run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
    { title: "Checklist", hint: "Cose da fare, convertibili in attività", icon: "☑", keywords: "checklist todo cose da fare attività", run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
    { title: "Toggle", hint: "Sezione espandibile", icon: "▸", keywords: "toggle espandibile dettagli comprimi", run: (e, r) => e.chain().focus().deleteRange(r).setDetails().run() },
    { title: "Citazione", hint: "Testo citato", icon: "❝", keywords: "citazione quote", run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
    { title: "Suggerimento", hint: "Riquadro TIP · scorciatoia «!tip »", icon: "💡", keywords: "suggerimento tip consiglio callout riquadro", run: (e, r) => e.chain().focus().deleteRange(r).toggleCallout("tip").run() },
    { title: "Attenzione", hint: "Riquadro WARNING · «!attenzione »", icon: "⚠️", keywords: "attenzione warning avviso callout riquadro", run: (e, r) => e.chain().focus().deleteRange(r).toggleCallout("warning").run() },
    { title: "Nota", hint: "Riquadro informativo · «!nota »", icon: "ℹ️", keywords: "nota info note callout riquadro", run: (e, r) => e.chain().focus().deleteRange(r).toggleCallout("info").run() },
    { title: "Importante", hint: "Riquadro di pericolo · «!importante »", icon: "⛔", keywords: "importante pericolo danger caution callout riquadro", run: (e, r) => e.chain().focus().deleteRange(r).toggleCallout("danger").run() },
    { title: "Fatto", hint: "Riquadro di conferma", icon: "✅", keywords: "fatto ok success callout riquadro", run: (e, r) => e.chain().focus().deleteRange(r).toggleCallout("success").run() },
    { title: "Codice", hint: "Blocco di codice o configurazione", icon: "</>", keywords: "codice code config cli", run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
    { title: "Tabella", hint: "Griglia 3×3", icon: "▦", keywords: "tabella table griglia", run: (e, r) => e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    {
      title: "Immagine",
      hint: "Carica un'immagine (oppure incollala o trascinala)",
      icon: "🖼",
      keywords: "immagine foto image screenshot",
      run: (e, r) => {
        e.chain().focus().deleteRange(r).run();
        onImage();
      },
    },
    { title: "Collegamento a pagina", hint: "Scrivi [[ e il titolo", icon: "[[", keywords: "link collegamento pagina wiki backlink", run: (e, r) => e.chain().focus().deleteRange(r).insertContent("[[").run() },
    { title: "Divisore", hint: "Linea di separazione", icon: "—", keywords: "divisore separatore linea hr", run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
    { title: "Data di oggi", hint: today, icon: "📅", keywords: "data oggi giorno", run: (e, r) => e.chain().focus().deleteRange(r).insertContent(today + " ").run() },
  ];
}

/** Menu «/» per inserire blocchi. */
export function slashCommand(getItems: () => SlashItem[]) {
  return Extension.create({
    name: "slashCommand",
    addProseMirrorPlugins() {
      return [
        Suggestion<SlashItem, SlashItem>({
          editor: this.editor,
          char: "/",
          allowSpaces: false,
          startOfLine: false,
          command: ({ editor, range, props }) => props.run(editor, range),
          items: ({ query }) => {
            const q = query.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
            return getItems().filter((i) => !q || i.title.toLowerCase().includes(q) || i.keywords.includes(q));
          },
          render: () => {
            let renderer: ReactRenderer<SlashMenuHandle> | null = null;
            const place = (rect: DOMRect | null | undefined) => {
              const el = renderer?.element as HTMLElement | undefined;
              if (!el || !rect) return;
              el.style.position = "fixed";
              el.style.zIndex = "70";
              el.style.left = `${Math.min(rect.left, window.innerWidth - 300)}px`;
              const below = rect.bottom + 6;
              el.style.top = below + 340 > window.innerHeight ? `${Math.max(8, rect.top - 346)}px` : `${below}px`;
            };
            return {
              onStart: (props) => {
                renderer = new ReactRenderer(SlashMenu, { props, editor: props.editor });
                document.body.appendChild(renderer.element);
                place(props.clientRect?.());
              },
              onUpdate: (props) => {
                renderer?.updateProps(props);
                place(props.clientRect?.());
              },
              onKeyDown: (props) => {
                if (props.event.key === "Escape") {
                  renderer?.element.remove();
                  return true;
                }
                return renderer?.ref?.onKeyDown(props.event) ?? false;
              },
              onExit: () => {
                renderer?.element.remove();
                renderer?.destroy();
                renderer = null;
              },
            };
          },
        }),
      ];
    },
  });
}

export function baseExtensions(placeholder: string, getItems: () => SlashItem[]) {
  return [
    Callout,
    FormatPainter,
    Search,
    HubCodeBlock,
    NoteLink,
    StarterKit.configure({
      codeBlock: false,
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
    }),
    Placeholder.configure({
      placeholder: ({ node }) => (node.type.name === "heading" ? "Titolo" : node.type.name === "detailsSummary" ? "Titolo della sezione" : placeholder),
      includeChildren: false,
    }),
    TaskList,
    HubTaskItem,
    TableKit.configure({ table: { resizable: true } }),
    Highlight.configure({ multicolor: true }),
    TextStyle,
    Color,
    FontSize,
    FontFamily,
    TextAlign.configure({ types: ["heading", "paragraph"], alignments: ["left", "center", "right", "justify"] }),
    Superscript,
    Subscript,
    Details.configure({ persist: true, HTMLAttributes: { class: "hub-details" } }),
    DetailsSummary,
    DetailsContent,
    HubImage,
    slashCommand(getItems),
  ];
}

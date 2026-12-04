/**
 * Copia formato (pennello), come in Word: un clic copia il formato della selezione e lo applica
 * alla prossima selezione; doppio clic lo tiene attivo finché non si preme Esc.
 */
import { Extension, type Editor } from "@tiptap/core";
import type { Mark } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";

interface PainterStorage {
  active: boolean;
  sticky: boolean;
  marks: { type: string; attrs: Record<string, unknown> }[];
  align: string | null;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    formatPainter: {
      copyFormat: (sticky?: boolean) => ReturnType;
      cancelFormat: () => ReturnType;
    };
  }
  interface Storage {
    formatPainter: PainterStorage;
  }
}

const KEY = new PluginKey("formatPainter");
/** I link non fanno parte del "formato": restano dove sono. */
const KEEP = new Set(["link"]);

export const painterActive = (editor: Editor) => !!editor.storage.formatPainter?.active;

function marksOfSelection(editor: Editor): readonly Mark[] {
  const { state } = editor;
  const { from, to, empty, $from } = state.selection;
  if (empty) return state.storedMarks ?? $from.marks();
  let found: readonly Mark[] | null = null;
  state.doc.nodesBetween(from, to, (n) => {
    if (found === null && n.isText) found = n.marks;
    return found === null;
  });
  return found ?? $from.marks();
}

function apply(editor: Editor) {
  const s = editor.storage.formatPainter;
  const { state, view } = editor;
  let { from, to } = state.selection;
  const tr = state.tr;
  if (from === to) {
    // nessuna selezione: come Word, applica alla parola sotto il cursore
    const $pos = state.doc.resolve(from);
    const text = $pos.parent.textContent;
    const off = $pos.parentOffset;
    let a = off,
      b = off;
    while (a > 0 && /[\p{L}\p{N}_-]/u.test(text[a - 1])) a--;
    while (b < text.length && /[\p{L}\p{N}_-]/u.test(text[b])) b++;
    if (a === b) return;
    from = $pos.start() + a;
    to = $pos.start() + b;
  }
  for (const [name, type] of Object.entries(state.schema.marks)) if (!KEEP.has(name)) tr.removeMark(from, to, type);
  for (const m of s.marks) {
    const type = state.schema.marks[m.type];
    if (type && !KEEP.has(m.type)) tr.addMark(from, to, type.create(m.attrs));
  }
  // allineamento del paragrafo
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock && "textAlign" in node.attrs) tr.setNodeMarkup(pos, undefined, { ...node.attrs, textAlign: s.align });
  });
  tr.setSelection(TextSelection.create(tr.doc, to));
  if (!s.sticky) stop(editor, tr);
  else tr.setMeta(KEY, "applied");
  view.dispatch(tr);
}

function stop(editor: Editor, tr?: import("@tiptap/pm/state").Transaction) {
  const s = editor.storage.formatPainter;
  s.active = false;
  s.sticky = false;
  editor.view.dom.classList.remove("hub-painting");
  if (tr) tr.setMeta(KEY, "stop");
  else editor.view.dispatch(editor.state.tr.setMeta(KEY, "stop"));
}

export const FormatPainter = Extension.create<object, PainterStorage>({
  name: "formatPainter",

  addStorage() {
    return { active: false, sticky: false, marks: [], align: null };
  },

  addCommands() {
    return {
      copyFormat:
        (sticky = false) =>
        ({ editor, tr }) => {
          const s = editor.storage.formatPainter;
          s.marks = marksOfSelection(editor).map((m) => ({ type: m.type.name, attrs: { ...m.attrs } }));
          s.align = (editor.state.selection.$from.parent.attrs.textAlign as string | undefined) ?? null;
          s.active = true;
          s.sticky = sticky;
          editor.view.dom.classList.add("hub-painting");
          // aggiorna i pulsanti con la transazione del comando
          tr.setMeta(KEY, "start").setMeta("addToHistory", false);
          return true;
        },
      cancelFormat:
        () =>
        ({ editor, tr }) => {
          if (!editor.storage.formatPainter.active) return false;
          stop(editor, tr);
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Shift-c": () => this.editor.commands.copyFormat(false),
      Escape: () => this.editor.commands.cancelFormat(),
    };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        key: KEY,
        props: {
          handleDOMEvents: {
            // si applica quando si finisce di selezionare con il mouse (o con un clic)
            mouseup: () => {
              if (!editor.storage.formatPainter.active) return false;
              setTimeout(() => editor.storage.formatPainter.active && apply(editor), 0);
              return false;
            },
          },
        },
      }),
    ];
  },
});

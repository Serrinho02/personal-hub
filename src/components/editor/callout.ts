/** Riquadri in evidenza come nelle documentazioni: suggerimento, nota, attenzione, importante, fatto. */
import { mergeAttributes, Node, wrappingInputRule } from "@tiptap/core";

export type CalloutType = "tip" | "info" | "warning" | "danger" | "success";

export const CALLOUTS: Record<CalloutType, { label: string; icon: string; md: string }> = {
  tip: { label: "Suggerimento", icon: "💡", md: "TIP" },
  info: { label: "Nota", icon: "ℹ️", md: "NOTE" },
  warning: { label: "Attenzione", icon: "⚠️", md: "WARNING" },
  danger: { label: "Importante", icon: "⛔", md: "CAUTION" },
  success: { label: "Fatto", icon: "✅", md: "IMPORTANT" },
};

const ALIASES: Record<string, CalloutType> = {
  tip: "tip",
  suggerimento: "tip",
  consiglio: "tip",
  info: "info",
  nota: "info",
  note: "info",
  warning: "warning",
  attenzione: "warning",
  warn: "warning",
  danger: "danger",
  importante: "danger",
  pericolo: "danger",
  caution: "danger",
  success: "success",
  ok: "success",
  fatto: "success",
};

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    callout: {
      /** inserisce o cambia il tipo; se è già di quel tipo lo toglie */
      toggleCallout: (type: CalloutType) => ReturnType;
      unsetCallout: () => ReturnType;
    };
  }
}

export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,

  addAttributes() {
    return {
      type: {
        default: "tip",
        parseHTML: (el: HTMLElement) => ALIASES[(el.getAttribute("data-callout") ?? "").toLowerCase()] ?? "tip",
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-callout": attrs.type, "data-label": CALLOUTS[attrs.type as CalloutType]?.label ?? "" }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-callout]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { class: "hub-callout" }), 0];
  },

  addCommands() {
    return {
      toggleCallout:
        (type) =>
        ({ editor, commands }) => {
          if (editor.isActive(this.name, { type })) return commands.lift(this.name);
          if (editor.isActive(this.name)) return commands.updateAttributes(this.name, { type });
          return commands.wrapIn(this.name, { type });
        },
      unsetCallout:
        () =>
        ({ commands }) =>
          commands.lift(this.name),
    };
  },

  addInputRules() {
    // «!tip », «!attenzione », «!nota »… all'inizio di una riga
    return [
      wrappingInputRule({
        find: new RegExp(`^!(${Object.keys(ALIASES).join("|")})\\s$`, "i"),
        type: this.type,
        getAttributes: (m) => ({ type: ALIASES[m[1].toLowerCase()] }),
      }),
    ];
  },
});

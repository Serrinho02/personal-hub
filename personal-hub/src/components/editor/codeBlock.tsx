import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { Check, ChevronDown, Copy, WrapText } from "lucide-react";
import { useState } from "react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { CODE_LANGUAGES, guessLanguage, lowlight } from "./codeLanguages";

function CodeBlockView({ node, updateAttributes, editor }: ReactNodeViewProps) {
  const [copied, setCopied] = useState(false);
  const language = (node.attrs.language as string | null) ?? "";
  const wrap = !!node.attrs.wrap;
  const detected = !language ? guessLanguage(node.textContent) : null;
  const label = CODE_LANGUAGES.find((l) => l.id === (language || detected))?.label;
  const lines = node.textContent.split("\n").length;
  return (
    <NodeViewWrapper className="hub-code group/code relative my-3" data-language={language || detected || undefined}>
      <div contentEditable={false} className="hub-code-bar flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap rounded-t-[8px] border border-b-0 border-line bg-panel-2 px-2 py-1 text-[11.5px] text-muted">
        <label className="relative flex min-w-0 items-center">
          <select
            aria-label="Linguaggio del blocco di codice"
            value={language}
            disabled={!editor.isEditable}
            onChange={(e) => updateAttributes({ language: e.target.value || null })}
            className="min-w-0 max-w-full cursor-pointer appearance-none truncate rounded-md bg-transparent py-0.5 pl-1.5 pr-5 font-medium text-muted outline-none hover:bg-hover hover:text-text"
          >
            {CODE_LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.id === "" ? (detected ? `Automatico · ${label}` : "Automatico") : l.label}
              </option>
            ))}
          </select>
          <ChevronDown size={11} className="pointer-events-none absolute right-1" />
        </label>
        <span className="ml-1 shrink-0 text-faint tabular">{lines} {lines === 1 ? "riga" : "righe"}</span>
        <span className="flex-1" />
        <button
          type="button"
          title={wrap ? "Non andare a capo" : "Vai a capo nelle righe lunghe"}
          aria-label="A capo automatico"
          aria-pressed={wrap}
          onClick={() => updateAttributes({ wrap: !wrap })}
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:bg-hover hover:text-text ${wrap ? "text-accent" : ""}`}
        >
          <WrapText size={13} />
        </button>
        <button
          type="button"
          title="Copia il codice"
          aria-label="Copia il codice"
          onClick={async () => {
            await navigator.clipboard.writeText(node.textContent).catch(() => {});
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1400);
          }}
          className="flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 hover:bg-hover hover:text-text"
        >
          {copied ? <Check size={13} className="text-ok" /> : <Copy size={13} />}
          {copied ? "Copiato" : "Copia"}
        </button>
      </div>
      <pre className={wrap ? "hub-code-wrap" : undefined}>
        <NodeViewContent<"code"> as="code" className={`hljs language-${language || detected || "plaintext"}`} />
      </pre>
    </NodeViewWrapper>
  );
}

/** Blocco di codice con evidenziazione (anche configurazioni FortiOS, Cisco, Aruba…), copia e scelta del linguaggio. */
export const HubCodeBlock = CodeBlockLowlight.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      wrap: { default: false, parseHTML: (el) => el.getAttribute("data-wrap") === "1", renderHTML: (a) => (a.wrap ? { "data-wrap": "1" } : {}) },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },
  addProseMirrorPlugins() {
    const parent = this.parent?.() ?? [];
    const type = this.type;
    return [
      ...parent,
      // se si incolla una configurazione in un blocco senza linguaggio, lo riconosce da sola
      new Plugin({
        key: new PluginKey("codeLanguageGuess"),
        appendTransaction(trs, _old, state) {
          if (!trs.some((t) => t.docChanged && t.getMeta("uiEvent") === "paste")) return null;
          const { $from } = state.selection;
          const node = $from.parent;
          if (node.type !== type || node.attrs.language) return null;
          const lang = guessLanguage(node.textContent);
          if (!lang) return null;
          return state.tr.setNodeMarkup($from.before(), undefined, { ...node.attrs, language: lang });
        },
      }),
    ];
  },
}).configure({ lowlight, defaultLanguage: null, enableTabIndentation: true, tabSize: 2 } as never);

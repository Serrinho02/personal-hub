/** Ricerca (e sostituzione) dentro la pagina: evidenzia tutte le occorrenze e scorre da una all'altra. */
import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface SearchStorage {
  query: string;
  caseSensitive: boolean;
  results: { from: number; to: number }[];
  current: number;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    search: {
      setSearch: (query: string, caseSensitive?: boolean) => ReturnType;
      findNext: () => ReturnType;
      findPrev: () => ReturnType;
      replaceCurrent: (text: string) => ReturnType;
      replaceAll: (text: string) => ReturnType;
      clearSearch: () => ReturnType;
    };
  }
  interface Storage {
    search: SearchStorage;
  }
}

const KEY = new PluginKey<DecorationSet>("hubSearch");
const norm = (s: string, cs: boolean) => (cs ? s : s.toLocaleLowerCase("it"));

/** Occorrenze dentro ogni blocco di testo (non attraversano i paragrafi). */
export function findMatches(doc: PMNode, query: string, caseSensitive = false): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  if (!query) return out;
  const q = norm(query, caseSensitive);
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = "";
    node.forEach((child) => {
      text += child.isText ? child.text! : "￼".repeat(child.nodeSize);
    });
    const t = norm(text, caseSensitive);
    let i = t.indexOf(q);
    while (i >= 0) {
      out.push({ from: pos + 1 + i, to: pos + 1 + i + query.length });
      i = t.indexOf(q, i + Math.max(1, query.length));
    }
    return false;
  });
  return out;
}

export const Search = Extension.create<object, SearchStorage>({
  name: "search",

  addStorage() {
    return { query: "", caseSensitive: false, results: [], current: 0 };
  },

  addCommands() {
    type Tr = import("@tiptap/pm/state").Transaction;
    /** Seleziona l'occorrenza `idx` nella transazione del comando (niente dispatch a parte). */
    const select = (tr: Tr, s: SearchStorage, idx: number, view?: import("@tiptap/pm/view").EditorView) => {
      if (!s.results.length) return false;
      s.current = ((idx % s.results.length) + s.results.length) % s.results.length;
      const r = s.results[s.current];
      tr.setSelection(TextSelection.create(tr.doc, r.from, r.to)).scrollIntoView().setMeta(KEY, true);
      // porta davvero l'occorrenza in vista anche dentro contenitori che scorrono
      if (view) requestAnimationFrame(() => view.dom.querySelector(".hub-search-current")?.scrollIntoView({ block: "center" }));
      return true;
    };
    return {
      setSearch:
        (query, caseSensitive = false) =>
        ({ tr, editor }) => {
          const s = editor.storage.search;
          s.query = query;
          s.caseSensitive = caseSensitive;
          s.results = findMatches(tr.doc, query, caseSensitive);
          // parte dall'occorrenza più vicina al cursore
          const idx = s.results.findIndex((r) => r.to >= tr.selection.from);
          s.current = idx < 0 ? 0 : idx;
          tr.setMeta(KEY, true).setMeta("addToHistory", false);
          return true;
        },
      findNext:
        () =>
        ({ tr, editor }) =>
          select(tr, editor.storage.search, editor.storage.search.current + 1, editor.view),
      findPrev:
        () =>
        ({ tr, editor }) =>
          select(tr, editor.storage.search, editor.storage.search.current - 1, editor.view),
      replaceCurrent:
        (text) =>
        ({ tr, editor }) => {
          const s = editor.storage.search;
          const r = s.results[s.current];
          if (!r) return false;
          if (text) tr.insertText(text, r.from, r.to);
          else tr.delete(r.from, r.to);
          s.results = findMatches(tr.doc, s.query, s.caseSensitive);
          const next = s.results.findIndex((x) => x.from >= r.from + text.length);
          if (s.results.length) select(tr, s, next < 0 ? 0 : next, editor.view);
          else tr.setMeta(KEY, true);
          return true;
        },
      replaceAll:
        (text) =>
        ({ tr, editor }) => {
          const s = editor.storage.search;
          if (!s.results.length) return false;
          // dalla fine all'inizio: le posizioni precedenti non si spostano
          for (const r of [...s.results].reverse()) {
            if (text) tr.insertText(text, r.from, r.to);
            else tr.delete(r.from, r.to);
          }
          s.results = findMatches(tr.doc, s.query, s.caseSensitive);
          s.current = 0;
          tr.setMeta(KEY, true);
          return true;
        },
      clearSearch:
        () =>
        ({ tr, editor }) => {
          const s = editor.storage.search;
          s.query = "";
          s.results = [];
          s.current = 0;
          tr.setMeta(KEY, true).setMeta("addToHistory", false);
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const ext = this;
    return [
      new Plugin<DecorationSet>({
        key: KEY,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old, _prev, state) {
            const s = ext.storage;
            if (!s.query) return DecorationSet.empty;
            if (tr.docChanged) {
              s.results = findMatches(state.doc, s.query, s.caseSensitive);
              if (s.current >= s.results.length) s.current = Math.max(0, s.results.length - 1);
            } else if (!tr.getMeta(KEY)) return old;
            return DecorationSet.create(
              state.doc,
              s.results.map((r, i) => Decoration.inline(r.from, r.to, { class: i === s.current ? "hub-search-match hub-search-current" : "hub-search-match" })),
            );
          },
        },
        props: {
          decorations(state) {
            return KEY.getState(state);
          },
        },
      }),
    ];
  },
});

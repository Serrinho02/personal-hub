import clsx from "clsx";
import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { AlignCenter, AlignJustify, AlignLeft, Bold, Paintbrush, Code, Columns2, Heading1, Heading2, Italic, Link2, Rows2, Strikethrough, Trash2, Underline } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { asHubError, backend } from "../../lib/backend";
import { toast } from "../../store/ui";
import { baseExtensions, slashItems } from "./extensions";
import { ColorMenu, FormatToolbar, setLink } from "./Toolbar";
import { OwnerContext } from "./ImageView";
import { EditorContextMenu, type MenuPos } from "./ContextMenu";
import { TextSelection } from "@tiptap/pm/state";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp", "image/svg+xml"];

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

async function insertImages(editor: Editor, ownerId: string, files: File[], pos?: number) {
  for (const file of files) {
    if (!IMAGE_TYPES.includes(file.type)) continue;
    try {
      const data = await readBase64(file);
      const ref = await backend().saveImage(ownerId, file.name || `immagine.${file.type.split("/")[1] ?? "png"}`, data, file.type);
      const chain = editor.chain().focus();
      if (pos !== undefined) chain.insertContentAt(pos, { type: "image", attrs: { src: ref } }).run();
      else chain.setImage({ src: ref }).run();
    } catch (e) {
      toast("error", `Immagine non salvata: ${asHubError(e).message}`);
    }
  }
}

function Btn({ title, active, onClick, children }: { title: string; active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={clsx("flex h-7 min-w-7 items-center justify-center rounded px-1 text-[12px]", active ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-text")}
    >
      {children}
    </button>
  );
}

export interface RichEditorProps {
  /** Id del proprietario delle immagini (la nota). */
  ownerId: string;
  doc: unknown;
  onChange: (doc: unknown, text: string) => void;
  placeholder?: string;
  className?: string;
  onReady?: (editor: Editor) => void;
  /** barra di formattazione completa in alto (stile Word) */
  toolbar?: boolean;
  /** ingrandimento del testo (1 = 100%) */
  zoom?: number;
  /** apre la ricerca nella pagina (pulsante nella barra) */
  onSearch?: () => void;
}

/** Editor a blocchi in stile Notion: «/» per i blocchi, immagini incollate o trascinate, tabelle, checklist, toggle. */
export function RichEditor({ ownerId, doc, onChange, placeholder = "Scrivi, oppure premi «/» per inserire un blocco…", className, onReady, toolbar, zoom = 1, onSearch }: RichEditorProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const lastEmitted = useRef<string>("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ownerRef = useRef(ownerId);
  ownerRef.current = ownerId;

  const flush = (editor: Editor) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const json = editor.getJSON();
    const s = JSON.stringify(json);
    if (s === lastEmitted.current) return;
    lastEmitted.current = s;
    changeRef.current(json, editor.getText({ blockSeparator: "\n" }));
  };

  const editor = useEditor({
    extensions: baseExtensions(placeholder, () => slashItems(() => fileRef.current?.click())),
    content: (doc as object) ?? "",
    editorProps: {
      attributes: { class: "hub-editor outline-none", spellcheck: "true", lang: "it" },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) => IMAGE_TYPES.includes(f.type));
        if (!files.length || !editorRef.current) return false;
        insertImages(editorRef.current, ownerRef.current, files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) => IMAGE_TYPES.includes(f.type));
        if (moved || !files.length || !editorRef.current) return false;
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        insertImages(editorRef.current, ownerRef.current, files, pos);
        return true;
      },
      handleClickOn: (_view, _pos, _node, _nodePos, event) => {
        const a = (event.target as HTMLElement).closest("a");
        if (a && (event.ctrlKey || event.metaKey)) {
          backend().openUrl(a.getAttribute("href") ?? "").catch((e) => toast("error", asHubError(e).message));
          return true;
        }
        return false;
      },
    },
    onCreate: ({ editor }) => {
      lastEmitted.current = JSON.stringify(editor.getJSON());
    },
    onUpdate: ({ editor }) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => flush(editor), 500);
    },
    onBlur: ({ editor }) => flush(editor),
  });
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;
  // la pagina corrente: serve ai collegamenti [[...]] (non collegare sé stessa, creare pagine accanto)
  if (editor) (editor.storage as unknown as { noteLink: { ownerId: string } }).noteLink.ownerId = ownerId;
  const [menu, setMenu] = useState<MenuPos | null>(null);

  /** Tasto destro: se si clicca fuori dalla selezione, il cursore si sposta lì (come in Word). */
  const onContextMenu = (e: React.MouseEvent) => {
    if (!editor || !editor.isEditable || !(e.target as HTMLElement).closest(".ProseMirror")) return;
    if ((e.target as HTMLElement).closest("[role=toolbar]")) return;
    e.preventDefault();
    // allinea subito la selezione dell'editor a quella sullo schermo
    (editor.view as unknown as { domObserver?: { flush(): void } }).domObserver?.flush();
    const hit = editor.view.posAtCoords({ left: e.clientX, top: e.clientY });
    const { from, to } = editor.state.selection;
    if (hit && (hit.pos < from || hit.pos > to)) {
      editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(hit.pos))));
    }
    editor.view.focus();
    setMenu({ x: e.clientX, y: e.clientY });
  };

  // Contenuto cambiato dall'esterno (altra finestra, ricaricamento, ripristino)
  useEffect(() => {
    if (!editor) return;
    const incoming = JSON.stringify(doc ?? null);
    if (incoming !== lastEmitted.current && !editor.isFocused) {
      editor.commands.setContent((doc as object) ?? "", { emitUpdate: false });
      lastEmitted.current = JSON.stringify(editor.getJSON());
    }
  }, [doc, editor]);

  useEffect(() => {
    if (editor) onReady?.(editor);
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps

  // Salva le modifiche in sospeso quando si cambia pagina o si chiude l'editor
  useEffect(() => () => {
    if (editorRef.current && timer.current) flush(editorRef.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!editor) return null;
  return (
    <div className={clsx("relative", className)}>
      <BubbleMenu editor={editor} pluginKey="format" className="z-30" shouldShow={({ editor, state }) => !toolbar && !state.selection.empty && !editor.isActive("image") && !editor.isActive("codeBlock")}>
        <div className="flex items-center gap-0.5 rounded-lg border border-line bg-panel p-1 shadow-xl">
          <Btn title="Grassetto (Ctrl+B)" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
            <Bold size={14} />
          </Btn>
          <Btn title="Corsivo (Ctrl+I)" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
            <Italic size={14} />
          </Btn>
          <Btn title="Sottolineato (Ctrl+U)" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}>
            <Underline size={14} />
          </Btn>
          <Btn title="Barrato" active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}>
            <Strikethrough size={14} />
          </Btn>
          <Btn title="Codice" active={editor.isActive("code")} onClick={() => editor.chain().focus().toggleCode().run()}>
            <Code size={14} />
          </Btn>
          <Btn title="Copia formato (doppio clic per usarlo più volte)" active={!!editor.storage.formatPainter?.active} onClick={() => (editor.storage.formatPainter?.active ? editor.commands.cancelFormat() : editor.commands.copyFormat(false))}>
            <Paintbrush size={14} />
          </Btn>
          <ColorMenu editor={editor} kind="text" current={editor.getAttributes("textStyle").color} />
          <ColorMenu editor={editor} kind="highlight" current={editor.getAttributes("highlight").color} />
          <span className="mx-0.5 h-5 w-px bg-line" />
          <Btn title="Titolo 1" active={editor.isActive("heading", { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}>
            <Heading1 size={15} />
          </Btn>
          <Btn title="Titolo 2" active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
            <Heading2 size={15} />
          </Btn>
          <span className="mx-0.5 h-5 w-px bg-line" />
          <Btn title="Allinea a sinistra" active={!editor.isActive({ textAlign: "center" }) && !editor.isActive({ textAlign: "justify" }) && !editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("left").run()}>
            <AlignLeft size={14} />
          </Btn>
          <Btn title="Centra" active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()}>
            <AlignCenter size={14} />
          </Btn>
          <Btn title="Giustifica" active={editor.isActive({ textAlign: "justify" })} onClick={() => editor.chain().focus().setTextAlign("justify").run()}>
            <AlignJustify size={14} />
          </Btn>
          <Btn title="Link" active={editor.isActive("link")} onClick={() => setLink(editor)}>
            <Link2 size={14} />
          </Btn>
        </div>
      </BubbleMenu>
      <BubbleMenu editor={editor} pluginKey="table" shouldShow={({ editor, state }) => state.selection.empty && editor.isActive("table")} options={{ placement: "top-start" }}>
        <div className="flex items-center gap-0.5 rounded-lg border border-line bg-panel p-1 text-[11.5px] shadow-xl">
          <Btn title="Riga sotto" onClick={() => editor.chain().focus().addRowAfter().run()}>
            <Rows2 size={13} />+
          </Btn>
          <Btn title="Colonna a destra" onClick={() => editor.chain().focus().addColumnAfter().run()}>
            <Columns2 size={13} />+
          </Btn>
          <Btn title="Elimina riga" onClick={() => editor.chain().focus().deleteRow().run()}>
            <Rows2 size={13} />−
          </Btn>
          <Btn title="Elimina colonna" onClick={() => editor.chain().focus().deleteColumn().run()}>
            <Columns2 size={13} />−
          </Btn>
          <Btn title="Elimina tabella" onClick={() => editor.chain().focus().deleteTable().run()}>
            <Trash2 size={13} />
          </Btn>
        </div>
      </BubbleMenu>
      {toolbar && <FormatToolbar editor={editor} onSearch={onSearch} />}
      {menu && <EditorContextMenu editor={editor} pos={menu} onClose={() => setMenu(null)} />}
      <div style={zoom !== 1 ? { zoom } : undefined} data-zoom={zoom} onContextMenu={onContextMenu}>
        <OwnerContext.Provider value={ownerId}>
          <EditorContent editor={editor} />
        </OwnerContext.Provider>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={IMAGE_TYPES.join(",")}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (editorRef.current) insertImages(editorRef.current, ownerRef.current, files);
        }}
      />
    </div>
  );
}

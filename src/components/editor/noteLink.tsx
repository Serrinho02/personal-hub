/** Collegamenti tra pagine in stile Obsidian: si scrive «[[», si sceglie (o si crea) la pagina. */
import { mergeAttributes, Node, type Editor, type Range } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, ReactRenderer, type ReactNodeViewProps } from "@tiptap/react";
import Suggestion from "@tiptap/suggestion";
import { PluginKey } from "@tiptap/pm/state";
import clsx from "clsx";
import { FileText, Folder, Mail, Plus } from "lucide-react";
import { createContext, forwardRef, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Note } from "../../core/types";
import { list, useHub } from "../../store/hub";
import { useUi } from "../../store/ui";
import { ipOnly, type DeviceKind } from "../../core/devices";
import { KindIcon as DeviceKindIcon } from "../DeviceIcons";

/** Come aprire una pagina collegata (nella pagina Appunti o dentro un progetto). */
export const NoteLinkContext = createContext<{ open: (id: string) => void } | null>(null);

export interface LinkItem {
  id?: string;
  /** "device": dispositivo dell'inventario */
  ref?: "note" | "device";
  deviceKind?: DeviceKind;
  title: string;
  create?: boolean;
  where?: string;
  kind?: Note["kind"];
}

const norm = (s: string) => s.toLocaleLowerCase("it").normalize("NFD").replace(/[̀-ͯ]/g, "");

function KindIcon({ kind, size = 12 }: { kind?: Note["kind"]; size?: number }) {
  if (kind === "folder") return <Folder size={size} className="text-amber-500" />;
  if (kind === "email") return <Mail size={size} className="text-sky-600" />;
  if (kind === "pdf") return <span className="rounded-sm bg-red-500 px-[2px] text-[7px] font-bold leading-[10px] text-white">PDF</span>;
  return <FileText size={size} />;
}

function DeviceLinkView({ id, fallback }: { id: string; fallback: string }) {
  const device = useHub((s) => s.devices[id]);
  const navigate = useUi((s) => s.navigate);
  const title = device ? device.name || device.mgmtIp : fallback || "dispositivo";
  return (
    <NodeViewWrapper
      as="span"
      data-device-link={id}
      role="link"
      tabIndex={-1}
      title={device ? [device.name, device.mgmtIp, [device.vendor, device.model].filter(Boolean).join(" "), device.location].filter(Boolean).join(" · ") : "Il dispositivo è stato eliminato dall'inventario"}
      onClick={(e: React.MouseEvent) => {
        e.preventDefault();
        if (device) navigate({ page: "network", id });
      }}
      className={clsx("hub-note-link is-device", !device && "is-missing")}
    >
      <span className="hub-note-link-icon" aria-hidden>
        <DeviceKindIcon kind={device?.kind ?? "other"} size={12} />
      </span>
      {title}
      {device?.mgmtIp && <span className="hub-device-ip">{ipOnly(device.mgmtIp)}</span>}
    </NodeViewWrapper>
  );
}

function LinkView(props: ReactNodeViewProps) {
  if (props.node.attrs.ref === "device") return <DeviceLinkView id={props.node.attrs.id as string} fallback={props.node.attrs.title as string} />;
  return <PageLinkView {...props} />;
}

function PageLinkView({ node }: ReactNodeViewProps) {
  const id = node.attrs.id as string;
  const note = useHub((s) => s.notes[id]);
  const ctx = useContext(NoteLinkContext);
  const navigate = useUi((s) => s.navigate);
  const title = note ? note.title || "Senza titolo" : (node.attrs.title as string) || "pagina";
  return (
    <NodeViewWrapper
      as="span"
      data-note-link={id}
      role="link"
      tabIndex={-1}
      title={note ? `Apri «${title}» (clic)` : "La pagina collegata è stata eliminata"}
      onClick={(e: React.MouseEvent) => {
        e.preventDefault();
        if (!note) return;
        if (ctx) ctx.open(id);
        else navigate({ page: "notes", id });
      }}
      className={clsx("hub-note-link", !note && "is-missing")}
    >
      <span className="hub-note-link-icon" aria-hidden>
        <KindIcon kind={note?.kind} />
      </span>
      {title}
    </NodeViewWrapper>
  );
}

export interface LinkMenuHandle {
  onKeyDown: (e: KeyboardEvent) => boolean;
}

const LinkMenu = forwardRef<LinkMenuHandle, { items: LinkItem[]; command: (i: LinkItem) => void; query: string }>(function LinkMenu({ items, command, query }, ref) {
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => setSel(0), [items]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);
  useImperativeHandle(ref, () => ({
    onKeyDown: (e) => {
      if (!items.length) return false;
      if (e.key === "ArrowDown") return setSel((s) => (s + 1) % items.length), true;
      if (e.key === "ArrowUp") return setSel((s) => (s - 1 + items.length) % items.length), true;
      if (e.key === "Enter" || e.key === "Tab") return command(items[sel]), true;
      return false;
    },
  }));
  return (
    <div ref={listRef} role="listbox" aria-label="Collega una pagina" className="anim-fade max-h-[320px] w-[320px] overflow-y-auto rounded-lg border border-line bg-panel p-1 shadow-xl">
      <div className="px-2 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Collega una pagina o un dispositivo</div>
      {items.length === 0 && <div className="px-2 py-2 text-[12.5px] text-muted">Scrivi il titolo della pagina…</div>}
      {items.map((it, i) => (
        <button
          key={(it.id ?? "new") + i}
          data-i={i}
          role="option"
          aria-selected={i === sel}
          type="button"
          onMouseEnter={() => setSel(i)}
          onMouseDown={(e) => (e.preventDefault(), command(it))}
          className={clsx("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left", i === sel && "bg-hover")}
        >
          <span className={clsx("flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-panel-2 text-muted", it.ref === "device" && "border-accent/30 bg-accent-soft text-accent")}>{it.create ? <Plus size={13} /> : it.ref === "device" ? <DeviceKindIcon kind={it.deviceKind ?? "other"} size={12} /> : <KindIcon kind={it.kind} />}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px]">{it.create ? <>Crea la pagina «{query.trim()}»</> : it.title}</span>
            {it.where && <span className="block truncate text-[11px] text-faint">{it.where}</span>}
          </span>
        </button>
      ))}
    </div>
  );
});

function linkItems(query: string, ownerId: string): LinkItem[] {
  const { notes, projects } = useHub.getState();
  const q = norm(query.trim());
  const all = list(notes).filter((n) => n.id !== ownerId);
  const scored = all
    .map((n) => {
      const t = norm(n.title || "");
      const score = !q ? 1 : t === q ? 4 : t.startsWith(q) ? 3 : t.includes(q) ? 2 : 0;
      return { n, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (b.n.updatedAt ?? "").localeCompare(a.n.updatedAt ?? ""))
    .slice(0, 8)
    .map(({ n }): LinkItem => ({ id: n.id, title: n.title || "Senza titolo", kind: n.kind, where: n.projectId ? projects[n.projectId]?.name : "Appunti" }));
  // dispositivi dell'inventario: per hostname, IP o seriale
  const devs = q
    ? list(useHub.getState().devices)
        .filter((d) => d.status !== "retired" || norm(d.name) === q)
        .map((d) => {
          const name = norm(d.name);
          const score = name === q || ipOnly(d.mgmtIp) === q ? 4 : name.startsWith(q) || d.mgmtIp.startsWith(q) ? 3 : name.includes(q) || norm(d.serial).includes(q) ? 2 : 0;
          return { d, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.d.name.localeCompare(b.d.name, "it", { numeric: true }))
        .slice(0, 5)
        .map(({ d }): LinkItem => ({ id: d.id, ref: "device", deviceKind: d.kind, title: d.name || d.mgmtIp, where: ["Dispositivo", d.mgmtIp, d.model].filter(Boolean).join(" · ") }))
    : [];
  const out = [...scored, ...devs].sort((a, b) => Number(norm(b.title) === q) - Number(norm(a.title) === q));
  if (q && !all.some((n) => norm(n.title || "") === q) && !devs.some((d) => norm(d.title) === q)) out.push({ title: query.trim(), create: true });
  return out;
}

async function createLinked(title: string, ownerId: string): Promise<string | null> {
  const { notes, addNote } = useHub.getState();
  const owner = notes[ownerId];
  const n = await addNote({ title, kind: "note", projectId: owner?.projectId, parentId: owner?.parentId, order: Date.now() });
  return n?.id ?? null;
}

function insertLink(editor: Editor, range: Range, id: string, title: string, ref: "note" | "device" = "note") {
  editor
    .chain()
    .focus()
    .insertContentAt(range, [
      { type: "noteLink", attrs: { id, title, ref } },
      { type: "text", text: " " },
    ])
    .run();
}

export const NoteLink = Node.create<Record<string, never>, { ownerId: string }>({
  name: "noteLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addStorage() {
    return { ownerId: "" };
  },
  addAttributes() {
    return {
      id: { default: "", parseHTML: (el) => el.getAttribute("data-note-link") ?? el.getAttribute("data-device-link") ?? "" },
      title: { default: "", parseHTML: (el) => el.textContent ?? "" },
      ref: { default: "note", parseHTML: (el) => (el.hasAttribute("data-device-link") ? "device" : "note"), renderHTML: (a) => (a.ref === "device" ? { "data-device-link": a.id } : {}) },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-note-link]" }, { tag: "span[data-device-link]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    if (node.attrs.ref === "device") return ["span", mergeAttributes(HTMLAttributes, { class: "hub-note-link is-device" }), node.attrs.title || "dispositivo"];
    return ["span", mergeAttributes(HTMLAttributes, { "data-note-link": node.attrs.id, class: "hub-note-link" }), node.attrs.title || "pagina"];
  },
  renderText({ node }) {
    if (node.attrs.ref === "device") {
      const d = useHub.getState().devices[node.attrs.id as string];
      return `[[${d?.name || node.attrs.title || "dispositivo"}${d?.mgmtIp ? ` ${ipOnly(d.mgmtIp)}` : ""}]]`;
    }
    const n = useHub.getState().notes[node.attrs.id as string];
    return `[[${n?.title || node.attrs.title || "pagina"}]]`;
  },
  addNodeView() {
    return ReactNodeViewRenderer(LinkView, { as: "span" });
  },
  addProseMirrorPlugins() {
    const editor = this.editor;
    const storage = this.storage;
    return [
      Suggestion<LinkItem, LinkItem>({
        editor,
        pluginKey: new PluginKey("noteLinkSuggest"),
        char: "[[",
        allowSpaces: true,
        startOfLine: false,
        items: ({ query }) => linkItems(query.replace(/\]+$/, ""), storage.ownerId),
        command: ({ editor, range, props }) => {
          // se si è già scritto «]]» lo assorbe
          const after = editor.state.doc.textBetween(range.to, Math.min(range.to + 2, editor.state.doc.content.size), "\n");
          const r = after.startsWith("]]") ? { ...range, to: range.to + 2 } : range;
          if (props.create) {
            void createLinked(props.title, storage.ownerId).then((id) => id && insertLink(editor, r, id, props.title));
          } else if (props.id) insertLink(editor, r, props.id, props.title, props.ref ?? "note");
        },
        render: () => {
          let renderer: ReactRenderer<LinkMenuHandle> | null = null;
          const place = (rect: DOMRect | null | undefined) => {
            const el = renderer?.element as HTMLElement | undefined;
            if (!el || !rect) return;
            el.style.position = "fixed";
            el.style.zIndex = "70";
            el.style.left = `${Math.min(rect.left, window.innerWidth - 330)}px`;
            const below = rect.bottom + 6;
            el.style.top = below + 330 > window.innerHeight ? `${Math.max(8, rect.top - 336)}px` : `${below}px`;
          };
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(LinkMenu, { props, editor: props.editor });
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

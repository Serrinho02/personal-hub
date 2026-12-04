import { ExternalLink, File as FileIcon, FileText, Paperclip, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Attachment } from "../core/types";
import { backend } from "../lib/backend";
import { formatSize, isImageMime, isPdf, saveFiles } from "../lib/files";
import { toast } from "../store/ui";

export const isImageAttachment = (a: Attachment) => a.kind === "file" && (isImageMime(a.mime) || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(a.name));

/** Aggiunge file a un elemento e segnala gli errori. */
export async function attachFiles(ownerId: string, files: File[], current: Attachment[], save: (list: Attachment[]) => Promise<unknown> | void) {
  if (!files.length) return;
  try {
    const added = await saveFiles(ownerId, files);
    await save([...current, ...added]);
    toast("success", added.length === 1 ? `Allegato «${added[0].name}»` : `${added.length} file allegati`);
  } catch (e) {
    toast("error", e instanceof Error ? e.message : String(e));
  }
}

function Lightbox({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  return createPortal(
    <div className="anim-fade fixed inset-0 z-[80] flex flex-col items-center justify-center bg-black/80 p-8" onClick={onClose}>
      <div className="mb-3 flex w-full max-w-5xl items-center gap-3 text-white/90">
        <span className="flex-1 truncate text-[13px]">{name}</span>
        <button type="button" aria-label="Chiudi" onClick={onClose} className="rounded-full p-1.5 hover:bg-white/10">
          <X size={18} />
        </button>
      </div>
      <img src={src} alt={name} className="max-h-[85vh] max-w-full rounded-lg object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
    </div>,
    document.body,
  );
}

/** Elenco degli allegati con anteprime: clic per aprire, cestino per togliere, pulsante e trascinamento per aggiungere. */
export function AttachmentsPanel({ ownerId, items, onChange }: { ownerId: string; items: Attachment[]; onChange: (list: Attachment[]) => Promise<unknown> | void }) {
  const input = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<Attachment | null>(null);
  const files = items.filter((a) => a.kind === "file");
  const links = items.filter((a) => a.kind === "link");
  const open = async (a: Attachment) => {
    if (a.kind === "link") return backend().openUrl(a.target);
    if (isImageAttachment(a)) return setView(a);
    if (!backend().isDesktop) return toast("info", "Nell'anteprima nel browser i file si aprono solo dall'app desktop");
    try {
      await backend().openAttachment(a.target);
    } catch (e) {
      toast("error", e instanceof Error ? e.message : String((e as { message?: string }).message ?? e));
    }
  };
  const remove = async (a: Attachment) => {
    await onChange(items.filter((x) => x.id !== a.id));
    if (a.kind === "file" && a.target.startsWith("attachments/")) backend().removeAttachment(a.target).catch(() => {});
  };
  return (
    <div className="flex flex-col gap-2">
      {files.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {files.map((a) => {
            const img = isImageAttachment(a);
            return (
              <div key={a.id} className="group relative overflow-hidden rounded-xl border border-line bg-panel-2">
                <button type="button" onClick={() => open(a)} title={`${a.name}${a.size ? ` · ${formatSize(a.size)}` : ""}`} className="flex aspect-[4/3] w-full items-center justify-center">
                  {img ? <img src={backend().assetUrl(a.target)} alt={a.name} className="h-full w-full object-cover" /> : isPdf(a) ? <FileText size={26} className="text-danger" /> : <FileIcon size={26} className="text-muted" />}
                </button>
                <div className="truncate border-t border-line bg-panel px-2 py-1 text-[11px]">{a.name}</div>
                <button type="button" title="Togli allegato" onClick={() => remove(a)} className="absolute right-1 top-1 hidden rounded-md bg-panel/90 p-1 text-muted shadow-sm hover:text-danger group-hover:block">
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      {links.map((a) => (
        <div key={a.id} className="group flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-[12.5px]">
          <ExternalLink size={13} className="text-muted" />
          <button type="button" onClick={() => open(a)} className="flex-1 truncate text-left text-accent hover:underline">
            {a.name || a.target}
          </button>
          <button type="button" title="Togli" onClick={() => remove(a)} className="text-faint opacity-0 hover:text-danger group-hover:opacity-100">
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => input.current?.click()} className="flex h-16 items-center justify-center gap-2 rounded-xl border border-dashed border-line text-[12.5px] text-muted transition-colors hover:border-accent hover:text-accent">
        <Paperclip size={15} /> Aggiungi file · oppure incolla (Ctrl+V) o trascina qui immagini e documenti
      </button>
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        onChange={async (e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = "";
          await attachFiles(ownerId, list, items, onChange);
        }}
      />
      {view && <Lightbox src={backend().assetUrl(view.target)} name={view.name} onClose={() => setView(null)} />}
    </div>
  );
}

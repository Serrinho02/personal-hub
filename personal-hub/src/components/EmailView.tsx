/** Lettura di un'email salvata negli appunti (.eml o .msg di Outlook). */
import clsx from "clsx";
import { Download, ExternalLink, FilePlus2, ImageOff, Loader2, Mail, Paperclip } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Note } from "../core/types";
import { asHubError, backend } from "../lib/backend";
import { formatAddress, isEmailFile, parseEmail, safeEmailHtml, type EmailAttachment, type ParsedEmail } from "../lib/email";
import { fileToBase64, formatSize, isPdf, readAttachment } from "../lib/files";
import { toast } from "../store/ui";
import { Menu, MenuItem } from "./ui";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 text-[13px] leading-relaxed">
      <span className="w-12 shrink-0 text-muted">{label}</span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
    </div>
  );
}

async function saveAttachment(a: EmailAttachment) {
  try {
    const dot = a.filename.lastIndexOf(".");
    const ext = dot > 0 ? a.filename.slice(dot + 1) : "bin";
    const name = dot > 0 ? a.filename.slice(0, dot) : a.filename;
    if (await backend().exportBinary(name, await fileToBase64(new Blob([a.data as BlobPart], { type: a.mimeType })), ext, ext.toUpperCase())) toast("success", `«${a.filename}» salvato`);
  } catch (e) {
    toast("error", asHubError(e).message);
  }
}

export default function EmailView({ note, header, onAddFiles }: { note: Note; header: (extra: (close: () => void) => ReactNode) => ReactNode; onAddFiles: (files: File[]) => void }) {
  const [mail, setMail] = useState<ParsedEmail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(300);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (!note.file) throw new Error("File dell'email mancante");
        const bytes = await readAttachment(note.file.target);
        const parsed = await parseEmail(bytes, note.file.name);
        if (alive) setMail(parsed);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [note.file]);

  const safe = useMemo(() => (mail ? safeEmailHtml(mail) : null), [mail]);
  const files = mail?.attachments.filter((a) => !a.inline || !mail.html?.includes(`cid:${a.contentId}`)) ?? [];

  /** iframe isolato (niente script): l'app legge solo l'altezza e intercetta i link per aprirli nel browser. */
  const onLoad = () => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    const fit = () => setHeight(Math.max(120, doc.documentElement.scrollHeight + 4));
    fit();
    doc.querySelectorAll("img").forEach((img) => img.addEventListener("load", fit));
    new ResizeObserver(fit).observe(doc.body);
    doc.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest("a");
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute("href") ?? "";
      if (/^(https?:|mailto:)/i.test(href)) backend().openUrl(href).catch((err) => toast("error", asHubError(err).message));
    });
  };

  const extra = (close: () => void) => (
    <>
      <MenuItem
        icon={<ExternalLink size={14} />}
        onClick={async () => {
          close();
          try {
            if (note.file) await backend().openAttachment(note.file.target);
          } catch (e) {
            toast("error", asHubError(e).message);
          }
        }}
      >
        Apri con Outlook / app predefinita
      </MenuItem>
      <div className="my-1 border-t border-line" />
    </>
  );

  const date = mail?.date ? new Date(mail.date) : null;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[900px] px-12 pb-16 pt-6">
        {header(extra)}
        {error ? (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-700">Impossibile leggere l'email: {error}</div>
        ) : !mail || !safe ? (
          <div className="flex justify-center py-16 text-muted">
            <Loader2 className="animate-spin" />
          </div>
        ) : (
          <div className="mt-5 flex flex-col gap-4">
            <div className="card flex flex-col gap-1 p-4">
              <div className="mb-1 flex items-start gap-2">
                <Mail size={16} className="mt-1 shrink-0 text-sky-600" />
                <div className="text-[16px] font-semibold leading-snug">{mail.subject || "(senza oggetto)"}</div>
              </div>
              {mail.from && <Field label="Da">{formatAddress(mail.from)}</Field>}
              {mail.to.length > 0 && <Field label="A">{mail.to.map(formatAddress).join(", ")}</Field>}
              {mail.cc.length > 0 && <Field label="Cc">{mail.cc.map(formatAddress).join(", ")}</Field>}
              {date && <Field label="Data">{date.toLocaleString("it-IT", { dateStyle: "full", timeStyle: "short" })}</Field>}
              {files.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5 border-t border-line pt-3">
                  {files.map((a, i) => {
                    const addable = isPdf({ name: a.filename, mime: a.mimeType }) || isEmailFile({ name: a.filename, type: a.mimeType });
                    return (
                      <Menu
                        key={i}
                        width={240}
                        trigger={(open) => (
                          <button type="button" onClick={open} title={a.filename} className="flex max-w-[260px] items-center gap-1.5 rounded-lg border border-line bg-panel-2 px-2.5 py-1.5 text-[12.5px] hover:border-accent">
                            <Paperclip size={13} className="shrink-0 text-muted" />
                            <span className="truncate">{a.filename}</span>
                            <span className="shrink-0 text-[11px] text-faint">{formatSize(a.size)}</span>
                          </button>
                        )}
                      >
                        {(close) => (
                          <>
                            <MenuItem icon={<Download size={14} />} onClick={() => (close(), saveAttachment(a))}>
                              Salva con nome…
                            </MenuItem>
                            {addable && (
                              <MenuItem icon={<FilePlus2 size={14} />} onClick={() => (close(), onAddFiles([new File([a.data as BlobPart], a.filename, { type: a.mimeType })]))}>
                                Aggiungi agli appunti
                              </MenuItem>
                            )}
                          </>
                        )}
                      </Menu>
                    );
                  })}
                </div>
              )}
            </div>
            {safe.blockedImages > 0 && (
              <div className="flex items-center gap-2 rounded-lg bg-panel-2 px-3 py-2 text-[12px] text-muted">
                <ImageOff size={14} /> {safe.blockedImages === 1 ? "1 immagine esterna non caricata" : `${safe.blockedImages} immagini esterne non caricate`} per privacy (servirebbero a chi ha inviato l'email per sapere che l'hai aperta).
              </div>
            )}
            {!mail.html && !mail.text?.trim() && (
              <div className="rounded-lg bg-panel-2 px-3 py-2 text-[12px] text-muted">Questa email non contiene testo leggibile qui: usa il menu ⋯ per aprirla con Outlook.</div>
            )}
            <div className={clsx("overflow-hidden rounded-xl border border-line bg-white shadow-sm")}>
              <iframe ref={frame} title="Contenuto dell'email" sandbox="allow-same-origin" srcDoc={safe.html} onLoad={onLoad} className="block w-full border-0" style={{ height }} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

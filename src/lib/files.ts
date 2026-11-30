/** File incollati o trascinati: lettura, salvataggio tra gli allegati, utilità di visualizzazione. */
import { newId } from "../core/ids";
import type { Attachment } from "../core/types";
import { backend } from "./backend";

export const MAX_FILE_MB = 100;

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("File non leggibile"));
    r.readAsDataURL(file);
  });
}

export const isImageMime = (m?: string) => !!m && /^image\/(png|jpe?g|gif|webp|bmp|svg\+xml)$/.test(m);
export const isPdf = (a: { mime?: string; name: string }) => a.mime === "application/pdf" || a.name.toLowerCase().endsWith(".pdf");

/** Nome sensato per le immagini incollate dagli appunti (che arrivano tutte come "image.png"). */
function displayName(f: File): string {
  if (f.name && f.name !== "image.png") return f.name;
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `immagine-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
}

/** Salva i file tra gli allegati dell'elemento e restituisce le voci da aggiungere. */
export async function saveFiles(ownerId: string, files: File[]): Promise<Attachment[]> {
  const out: Attachment[] = [];
  for (const f of files) {
    if (f.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`${f.name}: troppo grande (massimo ${MAX_FILE_MB} MB)`);
    const name = displayName(f);
    const ref = await backend().saveFile(ownerId, name, await fileToBase64(f), f.type);
    out.push({ id: newId(), name, kind: "file", target: ref, mime: f.type || undefined, size: f.size });
  }
  return out;
}

/** File presenti in un evento incolla o trascina. */
export function filesFrom(dt: DataTransfer | null): File[] {
  if (!dt) return [];
  if (dt.files && dt.files.length) return Array.from(dt.files);
  return Array.from(dt.items ?? [])
    .filter((i) => i.kind === "file")
    .map((i) => i.getAsFile())
    .filter((f): f is File => !!f);
}

export const formatSize = (n?: number) => (n === undefined ? "" : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** Contenuto di un allegato (decifrato dal core nell'app desktop). */
export async function readAttachment(ref: string): Promise<ArrayBuffer> {
  const res = await fetch(backend().assetUrl(ref));
  if (!res.ok) throw new Error(res.status === 423 ? "Dati bloccati: sblocca Personal Hub" : "Allegato non disponibile");
  return res.arrayBuffer();
}

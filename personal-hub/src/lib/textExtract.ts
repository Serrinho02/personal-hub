/**
 * Estrazione del testo da PDF ed email (con i loro allegati) per la ricerca a testo pieno.
 * Tutto avviene in locale; pdf.js e i parser email si caricano solo quando servono.
 */
import type { EmailAttachment } from "./email";

/** Limite di testo conservato per elemento (resta leggero nella cartella sincronizzata). */
export const FULLTEXT_MAX = 200_000;
const TEXT_EXT = /\.(txt|csv|log|cfg|conf|ini|json|xml|ya?ml|md|htm|html|cli|rsc|sh|ps1|py)$/i;

let pdfjsReady: Promise<typeof import("pdfjs-dist")> | null = null;
function pdfjs() {
  pdfjsReady ??= (async () => {
    const lib = await import("pdfjs-dist");
    const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    if (!lib.GlobalWorkerOptions.workerSrc) lib.GlobalWorkerOptions.workerSrc = worker;
    return lib;
  })();
  return pdfjsReady;
}

const clean = (s: string) => s.replace(/[ \t\f\v ]+/g, " ").replace(/\s*\n\s*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** Testo di tutte le pagine di un PDF (vuoto per PDF scansionati senza testo). */
export async function pdfText(bytes: ArrayBuffer, maxPages = 300): Promise<string> {
  const { getDocument } = await pdfjs();
  const assets = new URL("./pdfjs/", document.baseURI).href;
  const task = getDocument({ data: new Uint8Array(bytes.slice(0)), cMapUrl: assets + "cmaps/", cMapPacked: true, standardFontDataUrl: assets + "standard_fonts/", wasmUrl: assets + "wasm/", enableXfa: false });
  const doc = await task.promise;
  try {
    const out: string[] = [];
    let total = 0;
    for (let i = 1; i <= Math.min(doc.numPages, maxPages) && total < FULLTEXT_MAX; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      let line = "";
      for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) {
        line += it.str ?? "";
        if (it.hasEOL) line += "\n";
        else if (it.str && !it.str.endsWith(" ")) line += " ";
      }
      out.push(line);
      total += line.length;
      page.cleanup();
    }
    return clean(out.join("\n\n")).slice(0, FULLTEXT_MAX);
  } finally {
    void task.destroy();
  }
}

const htmlToText = (html: string) => {
  const d = new DOMParser().parseFromString(html, "text/html");
  d.querySelectorAll("style, script, head").forEach((e) => e.remove());
  d.querySelectorAll("br, p, div, tr, li, h1, h2, h3, h4").forEach((e) => e.append("\n"));
  return d.body?.textContent ?? "";
};

/** Testo di un allegato, se di un tipo leggibile (PDF, testo, configurazioni, email annidate). */
async function attachmentText(a: EmailAttachment, depth: number): Promise<string> {
  const buf = a.data.slice().buffer as ArrayBuffer;
  const name = a.filename || "";
  const type = (a.mimeType || "").toLowerCase();
  try {
    if (type === "application/pdf" || /\.pdf$/i.test(name)) return await pdfText(buf, 100);
    if (type.startsWith("text/html") || /\.html?$/i.test(name)) return htmlToText(new TextDecoder().decode(a.data));
    if (type.startsWith("text/") || TEXT_EXT.test(name)) return new TextDecoder().decode(a.data);
    if (depth < 1 && (type === "message/rfc822" || /\.(eml|msg)$/i.test(name))) return await emailText(buf, name, depth + 1);
  } catch {
    /* allegato illeggibile: si salta */
  }
  return "";
}

/** Corpo dell'email più il testo degli allegati leggibili. */
export async function emailText(bytes: ArrayBuffer, fileName: string, depth = 0): Promise<string> {
  const { parseEmail } = await import("./email");
  const m = await parseEmail(bytes, fileName);
  const parts = [m.subject, m.text?.trim() ? m.text : m.html ? htmlToText(m.html) : ""];
  for (const a of m.attachments) {
    if (a.inline && (a.mimeType || "").startsWith("image/")) continue;
    const t = await attachmentText(a, depth);
    if (t.trim()) parts.push(`\n[Allegato: ${a.filename}]\n${t}`);
    if (parts.join("").length > FULLTEXT_MAX) break;
  }
  return clean(parts.join("\n")).slice(0, FULLTEXT_MAX);
}

/** Testo pieno di un file di appunti (PDF o email). */
export async function fileFulltext(kind: "pdf" | "email", bytes: ArrayBuffer, fileName: string): Promise<string> {
  return kind === "pdf" ? pdfText(bytes) : emailText(bytes, fileName);
}

/** Frammento del testo intorno alla prima occorrenza (per mostrare dove si è trovato). */
export function snippetAround(text: string, terms: string[], radius = 60): string | null {
  const low = text.toLocaleLowerCase("it").normalize("NFD").replace(/[̀-ͯ]/g, "");
  let at = -1;
  for (const t of terms) {
    const i = low.indexOf(t);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  if (at < 0) return null;
  const start = Math.max(0, at - radius);
  const end = Math.min(text.length, at + radius * 2);
  return (start > 0 ? "…" : "") + text.slice(start, end).replace(/\s+/g, " ").trim() + (end < text.length ? "…" : "");
}

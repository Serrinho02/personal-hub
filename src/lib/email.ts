/**
 * Lettura delle email salvate: .eml (standard MIME) e .msg (Outlook), tutto in locale.
 * L'HTML viene ripulito (niente script, eventi, moduli o contenuti incorporati) e le
 * immagini esterne non vengono caricate, per privacy e sicurezza.
 */

export interface EmailAddress {
  name?: string;
  address?: string;
}
export interface EmailAttachment {
  filename: string;
  mimeType: string;
  size: number;
  contentId?: string;
  inline: boolean;
  data: Uint8Array;
}
export interface ParsedEmail {
  subject: string;
  from?: EmailAddress;
  to: EmailAddress[];
  cc: EmailAddress[];
  date?: string;
  html?: string;
  text?: string;
  attachments: EmailAttachment[];
}

export const isEmailFile = (f: { name: string; type?: string }) => /\.(eml|msg)$/i.test(f.name) || f.type === "message/rfc822" || f.type === "application/vnd.ms-outlook";

const MIME_BY_EXT: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", txt: "text/plain", eml: "message/rfc822", msg: "application/vnd.ms-outlook", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", zip: "application/zip" };
const mimeFromName = (n: string) => MIME_BY_EXT[n.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

function toDateIso(v?: string | Date | null): string | undefined {
  if (!v) return undefined;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

async function parseEml(bytes: ArrayBuffer): Promise<ParsedEmail> {
  const PostalMime = (await import("postal-mime")).default;
  const e = await PostalMime.parse(bytes);
  const addr = (a?: { name?: string; address?: string } | null): EmailAddress | undefined => (a ? { name: a.name || undefined, address: a.address || undefined } : undefined);
  const list = (xs?: ({ name?: string; address?: string; group?: { name?: string; address?: string }[] } | null)[] | null) => (xs ?? []).flatMap((x) => (x?.group ? x.group.map((g) => addr(g)!) : x ? [addr(x)!] : []));
  return {
    subject: e.subject ?? "",
    from: addr(e.from as { name?: string; address?: string } | undefined),
    to: list(e.to as never),
    cc: list(e.cc as never),
    date: toDateIso(e.date),
    html: e.html || undefined,
    text: e.text || undefined,
    attachments: (e.attachments ?? []).map((a) => {
      const data = typeof a.content === "string" ? new TextEncoder().encode(a.content) : new Uint8Array(a.content as ArrayBuffer);
      return { filename: a.filename || "allegato", mimeType: a.mimeType || mimeFromName(a.filename ?? ""), size: data.byteLength, contentId: a.contentId?.replace(/^<|>$/g, ""), inline: a.disposition === "inline" || !!a.related, data };
    }),
  };
}

async function parseMsg(bytes: ArrayBuffer): Promise<ParsedEmail> {
  // modulo CommonJS: a seconda del bundler la classe è in default o in default.default
  const mod = (await import("@kenjiuno/msgreader")) as unknown as { default: { default?: unknown } };
  const MsgReader = (mod.default.default ?? mod.default) as typeof import("@kenjiuno/msgreader").default;
  const r = new MsgReader(bytes);
  const d = r.getFileData();
  let html = d.bodyHtml;
  if (!html && d.html?.length) {
    const cp = d.internetCodepage ?? 65001;
    const enc = cp === 65001 ? "utf-8" : cp === 1252 ? "windows-1252" : cp === 28591 ? "iso-8859-1" : cp === 28605 ? "iso-8859-15" : "utf-8";
    try {
      html = new TextDecoder(enc).decode(d.html);
    } catch {
      html = new TextDecoder().decode(d.html);
    }
  }
  let text = d.body;
  // molti messaggi Outlook hanno il corpo solo in RTF compresso (spesso con l'HTML dentro)
  if (!html && d.compressedRtf?.length) {
    try {
      const { decompressRTF } = await import("@kenjiuno/decompressrtf");
      const { rtfToBody } = await import("./rtf");
      const rtf = new TextDecoder("latin1").decode(new Uint8Array(decompressRTF(Array.from(d.compressedRtf))));
      const body = rtfToBody(rtf);
      html = body.html;
      if (!text?.trim() && body.text) text = body.text;
    } catch {
      /* resta il testo semplice */
    }
  }
  const recips = (type: "to" | "cc") => (d.recipients ?? []).filter((x) => (x.recipType ?? "to") === type).map((x) => ({ name: x.name || undefined, address: x.smtpAddress || x.email || undefined }));
  const attachments: EmailAttachment[] = [];
  for (const a of d.attachments ?? []) {
    try {
      const att = r.getAttachment(a);
      const filename = a.innerMsgContent ? `${a.name || a.fileName || "messaggio"}.msg`.replace(/\.msg\.msg$/i, ".msg") : att.fileName || a.fileName || "allegato";
      const data = att.content instanceof Uint8Array ? att.content : new Uint8Array(att.content as ArrayBuffer);
      if (!data.byteLength) continue;
      attachments.push({ filename, mimeType: a.attachMimeTag || mimeFromName(filename), size: data.byteLength, contentId: a.pidContentId?.replace(/^<|>$/g, ""), inline: !!a.attachmentHidden || !!a.pidContentId, data });
    } catch {
      /* allegato illeggibile: si salta */
    }
  }
  return {
    subject: d.subject ?? "",
    from: d.senderName || d.senderEmail || d.senderSmtpAddress ? { name: d.senderName || undefined, address: d.senderSmtpAddress || d.senderEmail || undefined } : undefined,
    to: recips("to"),
    cc: recips("cc"),
    date: toDateIso(d.messageDeliveryTime ?? d.clientSubmitTime ?? d.creationTime),
    html: html || undefined,
    text: text || undefined,
    attachments,
  };
}

/** Riconosce il formato dal contenuto (i .msg sono file OLE) e dal nome. */
export async function parseEmail(bytes: ArrayBuffer, fileName = ""): Promise<ParsedEmail> {
  const head = new Uint8Array(bytes.slice(0, 8));
  const ole = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;
  return ole || /\.msg$/i.test(fileName) ? parseMsg(bytes) : parseEml(bytes);
}

const b64 = (data: Uint8Array) => {
  let s = "";
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
};

/**
 * HTML pronto da mostrare in un iframe isolato: niente script né contenuti attivi,
 * immagini incorporate (cid:) trasformate in dati, immagini remote bloccate.
 */
export function safeEmailHtml(email: ParsedEmail): { html: string; blockedImages: number } {
  const doc = new DOMParser().parseFromString(email.html ?? `<pre>${(email.text ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!)}</pre>`, "text/html");
  doc.querySelectorAll("script, iframe, frame, frameset, object, embed, applet, form, input, button, textarea, select, meta[http-equiv], link, base").forEach((el) => el.remove());
  let blocked = 0;
  const cids = new Map(email.attachments.filter((a) => a.contentId).map((a) => [a.contentId!.toLowerCase(), a]));
  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of [...el.attributes]) {
      const n = attr.name.toLowerCase();
      const v = attr.value.trim();
      if (n.startsWith("on") || n === "srcdoc" || n === "formaction") el.removeAttribute(attr.name);
      else if ((n === "href" || n === "src" || n === "action" || n === "xlink:href") && /^\s*(javascript|vbscript|data:text\/html)/i.test(v)) el.removeAttribute(attr.name);
    }
    if (el.tagName === "IMG" || el.tagName === "IMAGE") {
      const src = el.getAttribute("src") ?? "";
      if (/^cid:/i.test(src)) {
        const att = cids.get(src.slice(4).toLowerCase());
        if (att) el.setAttribute("src", `data:${att.mimeType};base64,${b64(att.data)}`);
        else el.removeAttribute("src");
      } else if (/^(https?:)?\/\//i.test(src)) {
        el.setAttribute("data-blocked-src", src);
        el.removeAttribute("src");
        el.removeAttribute("srcset");
        blocked++;
      }
    }
    // sfondi remoti negli stili in linea
    const style = el.getAttribute("style");
    if (style && /url\(/i.test(style)) el.setAttribute("style", style.replace(/url\([^)]*\)/gi, "none"));
    if (el.hasAttribute("background")) el.removeAttribute("background");
  });
  doc.querySelectorAll("style").forEach((s) => {
    s.textContent = (s.textContent ?? "").replace(/@import[^;]+;/gi, "").replace(/url\([^)]*\)/gi, "none");
  });
  const head = `<meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;background:#fff;color:#111827}body{padding:18px 20px;font:14px/1.5 "Segoe UI",system-ui,sans-serif;word-wrap:break-word;overflow-wrap:anywhere}img{max-width:100%;height:auto}pre{white-space:pre-wrap;font:13px/1.5 Consolas,monospace}table{max-width:100%}a{color:#2563eb}</style>`;
  return { html: `<!doctype html><html><head>${head}${doc.head.innerHTML}</head><body>${doc.body.innerHTML}</body></html>`, blockedImages: blocked };
}

export const formatAddress = (a?: EmailAddress) => (!a ? "" : a.name && a.address ? `${a.name} <${a.address}>` : (a.name ?? a.address ?? ""));

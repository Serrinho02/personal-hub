/**
 * Sostituto minimo di iconv-lite per il browser (lo usa il lettore dei .msg di Outlook):
 * la libreria originale richiede i flussi di Node.js, qui bastano TextDecoder/TextEncoder.
 */
const ALIASES: Record<string, string> = { cp1252: "windows-1252", ansi: "windows-1252", latin1: "iso-8859-1", binary: "iso-8859-1", ucs2: "utf-16le", utf16le: "utf-16le", "utf-16": "utf-16le", cp932: "shift_jis", sjis: "shift_jis", cp936: "gbk", cp949: "euc-kr", cp950: "big5" };

function label(enc?: string) {
  const e = (enc ?? "utf-8").toLowerCase().replace(/_/g, "-");
  if (ALIASES[e.replace(/-/g, "")]) return ALIASES[e.replace(/-/g, "")];
  const cp = /^(?:cp|windows-?)(\d+)$/.exec(e);
  if (cp) return cp[1] === "65001" ? "utf-8" : `windows-${cp[1]}`;
  return e;
}

export function decode(buf: Uint8Array | ArrayBuffer, encoding?: string): string {
  try {
    return new TextDecoder(label(encoding)).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

export function encode(str: string, encoding?: string): Uint8Array {
  const e = label(encoding);
  if (e === "utf-16le") {
    const out = new Uint8Array(str.length * 2);
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      out[i * 2] = c & 255;
      out[i * 2 + 1] = c >> 8;
    }
    return out;
  }
  if (e === "utf-8") return new TextEncoder().encode(str);
  // codifiche a un byte: i caratteri fuori tabella diventano «?»
  return Uint8Array.from(str, (ch) => (ch.charCodeAt(0) < 256 ? ch.charCodeAt(0) : 63));
}

export function encodingExists(encoding: string): boolean {
  try {
    new TextDecoder(label(encoding));
    return true;
  } catch {
    return false;
  }
}

export default { decode, encode, encodingExists };

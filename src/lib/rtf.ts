/**
 * Estrae il corpo di un messaggio Outlook salvato come RTF compresso.
 * - RTF con HTML incapsulato (\fromhtml1, il caso più comune): ricostruisce l'HTML originale
 *   seguendo le regole di MS-OXRTFEX (gruppi \*\htmltag, testo fuori da \htmlrtf).
 * - RTF normale: ne ricava il testo semplice.
 */

/** Destinazioni RTF da saltare quando non si è dentro un tag HTML. */
const SKIP = new Set(["fonttbl", "colortbl", "stylesheet", "info", "pict", "header", "footer", "listtable", "listoverridetable", "rsidtbl", "generator", "xmlnstbl", "themedata", "colorschememapping", "latentstyles", "datastore", "object", "fldinst"]);

function decoderFor(cp: number) {
  try {
    return new TextDecoder(cp === 65001 ? "utf-8" : cp === 932 ? "shift_jis" : cp === 936 ? "gbk" : cp === 949 ? "euc-kr" : cp === 950 ? "big5" : `windows-${cp}`);
  } catch {
    return new TextDecoder("windows-1252");
  }
}

export function rtfToBody(rtf: string): { html?: string; text?: string } {
  const fromHtml = /\\fromhtml1/.test(rtf.slice(0, 400));
  const cpMatch = /\\ansicpg(\d+)/.exec(rtf.slice(0, 400));
  const dec = decoderFor(cpMatch ? Number(cpMatch[1]) : 1252);

  interface State {
    skip: boolean; // destinazione ignorata
    htmltag: boolean; // dentro \*\htmltag: si emette tutto
    htmlrtf: boolean; // testo solo-RTF da sopprimere
    uc: number;
  }
  const stack: State[] = [];
  let st: State = { skip: false, htmltag: false, htmlrtf: false, uc: 1 };
  let out = "";
  let bytes: number[] = [];
  let skipChars = 0;
  let groupStart = false; // primo elemento del gruppo (per riconoscere le destinazioni)
  let starDest = false;

  const flushBytes = () => {
    if (bytes.length) {
      out += dec.decode(new Uint8Array(bytes));
      bytes = [];
    }
  };
  const emitting = () => !st.skip && (fromHtml ? st.htmltag || !st.htmlrtf : true);
  const emit = (s: string) => {
    if (!emitting()) return;
    flushBytes();
    out += s;
  };

  let i = 0;
  const n = rtf.length;
  while (i < n) {
    const ch = rtf[i];
    if (ch === "{") {
      flushBytes();
      stack.push(st);
      st = { ...st };
      groupStart = true;
      starDest = false;
      i++;
      continue;
    }
    if (ch === "}") {
      flushBytes();
      st = stack.pop() ?? st;
      groupStart = false;
      i++;
      continue;
    }
    if (ch === "\\") {
      const next = rtf[i + 1];
      if (next === "'") {
        const hexv = Number.parseInt(rtf.substr(i + 2, 2), 16);
        i += 4;
        if (skipChars > 0) {
          skipChars--;
          continue;
        }
        if (emitting() && Number.isFinite(hexv)) bytes.push(hexv);
        groupStart = false;
        continue;
      }
      if (next === "*") {
        starDest = true;
        i += 2;
        continue;
      }
      if (next === "\\" || next === "{" || next === "}") {
        emit(next);
        i += 2;
        groupStart = false;
        continue;
      }
      if (next === "~") (emit(" "), (i += 2));
      else if (next === "-" || next === "_") i += 2;
      else if (next === "\r" || next === "\n") (emit(fromHtml ? "\r\n" : "\n"), (i += 2));
      if (next === "~" || next === "-" || next === "_" || next === "\r" || next === "\n") {
        groupStart = false;
        continue;
      }
      // parola di controllo
      const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i, i + 40));
      if (!m) {
        i++;
        continue;
      }
      i += m[0].length;
      const word = m[1];
      const param = m[2] !== undefined ? Number(m[2]) : undefined;
      const isDest = groupStart;
      groupStart = false;
      if (isDest) {
        if (word === "htmltag" || word === "mhtmltag") {
          // il tag originale si emette; la versione modificata (mhtmltag) si ignora
          if (word === "htmltag") st.htmltag = true;
          else st.skip = true;
          starDest = false;
          continue;
        }
        if ((starDest && !st.htmltag) || SKIP.has(word)) {
          st.skip = true;
          starDest = false;
          continue;
        }
      }
      starDest = false;
      switch (word) {
        case "htmlrtf":
          st.htmlrtf = param !== 0;
          break;
        case "par":
        case "line":
          emit(fromHtml ? "\r\n" : "\n");
          break;
        case "tab":
          emit("\t");
          break;
        case "uc":
          st.uc = param ?? 1;
          break;
        case "u": {
          if (param !== undefined) {
            emit(String.fromCharCode(param < 0 ? param + 65536 : param));
            skipChars = st.uc;
          }
          break;
        }
        case "emdash":
          emit("—");
          break;
        case "endash":
          emit("–");
          break;
        case "lquote":
          emit("‘");
          break;
        case "rquote":
          emit("’");
          break;
        case "ldblquote":
          emit("“");
          break;
        case "rdblquote":
          emit("”");
          break;
        case "bullet":
          emit("•");
          break;
      }
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      i++;
      continue;
    }
    groupStart = false;
    if (skipChars > 0) {
      skipChars--;
      i++;
      continue;
    }
    // testo: fino al prossimo carattere speciale
    let j = i;
    while (j < n && rtf[j] !== "\\" && rtf[j] !== "{" && rtf[j] !== "}" && rtf[j] !== "\r" && rtf[j] !== "\n") j++;
    emit(rtf.slice(i, j));
    i = j;
  }
  flushBytes();
  return fromHtml ? { html: out } : { text: out.replace(/\n{3,}/g, "\n\n").trim() };
}

import { useHub } from "../store/hub";
/**
 * Esportazione di una pagina degli appunti in Word (.docx) e PDF, tutta in locale.
 * Si parte dal documento dell'editor (JSON di TipTap) e si ricostruiscono titoli, formattazione,
 * elenchi, checklist, tabelle, riquadri, codice e immagini.
 */
import type { PMNode } from "../core/markdown";
import { backend } from "./backend";

type Mark = NonNullable<PMNode["marks"]>[number];

const CALLOUT: Record<string, { label: string; color: string; fill: string }> = {
  tip: { label: "Suggerimento", color: "16A34A", fill: "ECFDF3" },
  info: { label: "Nota", color: "2563EB", fill: "EFF6FF" },
  warning: { label: "Attenzione", color: "D97706", fill: "FFF7E6" },
  danger: { label: "Importante", color: "DC2626", fill: "FEF2F2" },
  success: { label: "Fatto", color: "7C3AED", fill: "F5F3FF" },
};

/** Larghezza utile della pagina A4 con margini di 2 cm, in pixel CSS (96 dpi). */
const PAGE_PX = 642;
/** Larghezza del testo nell'editor, per convertire le dimensioni in pixel scelte con le maniglie. */
const EDITOR_PX = 724;

const hex = (c?: unknown) => {
  if (typeof c !== "string") return undefined;
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim()) ?? /^#?([0-9a-f]{3})$/i.exec(c.trim());
  if (m) return (m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1]).toUpperCase();
  const rgb = /rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(c);
  return rgb ? rgb.slice(1, 4).map((x) => Number(x).toString(16).padStart(2, "0")).join("").toUpperCase() : undefined;
};
const px = (v?: unknown) => {
  const n = Number.parseFloat(String(v ?? ""));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const firstFont = (f?: unknown) => (typeof f === "string" ? f.split(",")[0].replace(/["']/g, "").trim() : undefined);
const markOf = (marks: Mark[] | undefined, type: string) => marks?.find((m) => m.type === type);

interface LoadedImage {
  data: Uint8Array;
  dataUrl: string;
  type: "png" | "jpg";
  width: number;
  height: number;
}

/** Carica un'immagine (anche cifrata, tramite il protocollo dell'app) e la normalizza in PNG/JPEG. */
async function loadImage(src: string): Promise<LoadedImage | null> {
  try {
    const url = src.startsWith("data:") ? src : backend().assetUrl(src);
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d")!;
    const jpg = blob.type === "image/jpeg";
    if (jpg) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.drawImage(bmp, 0, 0);
    const dataUrl = c.toDataURL(jpg ? "image/jpeg" : "image/png", 0.92);
    const bin = atob(dataUrl.split(",")[1]);
    const data = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
    return { data, dataUrl, type: jpg ? "jpg" : "png", width: bmp.width, height: bmp.height };
  } catch {
    return null;
  }
}

/** Dimensione in pagina (px a 96 dpi) secondo la larghezza scelta nell'editor. */
function imageBox(img: LoadedImage, width: unknown) {
  let w: number;
  if (typeof width === "string" && width.endsWith("%")) w = (PAGE_PX * Number.parseFloat(width)) / 100;
  else if (px(width)) w = (Math.min(px(width)!, EDITOR_PX) / EDITOR_PX) * PAGE_PX;
  else w = Math.min(img.width, PAGE_PX);
  w = Math.max(16, Math.min(w, PAGE_PX));
  return { width: Math.round(w), height: Math.round((w * img.height) / img.width) };
}

/** Raccoglie e carica una volta sola tutte le immagini del documento. */
async function loadAllImages(doc: PMNode) {
  const srcs = new Set<string>();
  const walk = (n: PMNode) => {
    if (n.type === "image" && typeof n.attrs?.src === "string") srcs.add(n.attrs.src);
    n.content?.forEach(walk);
  };
  walk(doc);
  const map = new Map<string, LoadedImage>();
  await Promise.all(
    [...srcs].map(async (s) => {
      const img = await loadImage(s);
      if (img) map.set(s, img);
    }),
  );
  return map;
}

const blockText = (n: PMNode): string => (n.text ?? "") + (n.content ?? []).map(blockText).join(n.type === "codeBlock" ? "" : "");

// ------------------------------------------------------------------ Word

/** Titolo attuale di una pagina collegata ([[...]]). */
function linkTitle(n: { attrs?: Record<string, unknown> }): string {
  const id = String(n.attrs?.id ?? "");
  return useHub.getState().notes[id]?.title || String(n.attrs?.title ?? "") || "pagina";
}

export async function noteToDocx(title: string, doc: PMNode): Promise<Blob> {
  const d = await import("docx");
  const { AlignmentType, BorderStyle, ExternalHyperlink, HeadingLevel, ImageRun, LevelFormat, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } = d;
  const images = await loadAllImages(doc);
  type Child = InstanceType<typeof Paragraph> | InstanceType<typeof Table>;
  type Run = InstanceType<typeof TextRun> | InstanceType<typeof ExternalHyperlink> | InstanceType<typeof ImageRun>;
  let orderedInstance = 0;

  const align = (a?: unknown) => ({ center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED, left: AlignmentType.LEFT })[String(a ?? "left")] ?? undefined;

  const runs = (nodes: PMNode[] | undefined, base: Record<string, unknown> = {}): Run[] =>
    (nodes ?? []).flatMap<Run>((n) => {
      if (n.type === "hardBreak") return [new TextRun({ text: "", break: 1, ...base })];
      if (n.type === "noteLink") return [new TextRun({ text: linkTitle(n), color: "4F46E5", underline: {}, ...base })];
      if (n.type !== "text" || !n.text) return [];
      const m = n.marks;
      const ts = markOf(m, "textStyle")?.attrs ?? {};
      const hl = markOf(m, "highlight");
      const opts = {
        ...base,
        text: n.text,
        bold: !!markOf(m, "bold") || (base.bold as boolean | undefined),
        italics: !!markOf(m, "italic") || (base.italics as boolean | undefined),
        underline: markOf(m, "underline") || markOf(m, "link") ? {} : undefined,
        strike: !!markOf(m, "strike"),
        superScript: !!markOf(m, "superscript"),
        subScript: !!markOf(m, "subscript"),
        color: hex(ts.color) ?? (markOf(m, "link") ? "2563EB" : (base.color as string | undefined)),
        size: px(ts.fontSize) ? Math.round(px(ts.fontSize)! * 0.75 * 2) : (base.size as number | undefined),
        font: markOf(m, "code") ? "Consolas" : (firstFont(ts.fontFamily) ?? (base.font as string | undefined)),
        shading: hl ? { type: ShadingType.CLEAR, color: "auto", fill: hex(hl.attrs?.color) ?? "FEF08A" } : markOf(m, "code") ? { type: ShadingType.CLEAR, color: "auto", fill: "F3F4F6" } : undefined,
      };
      const run = new TextRun(opts);
      const link = markOf(m, "link");
      return [link ? new ExternalHyperlink({ link: String(link.attrs?.href ?? ""), children: [run] }) : run];
    });

  const blocks = (nodes: PMNode[] | undefined, ctx: { level?: number; list?: { ref: string; instance: number }; shade?: { fill: string; color: string }; quote?: boolean; maxW?: number } = {}): Child[] =>
    (nodes ?? []).flatMap<Child>((n) => {
      const frame = ctx.shade
        ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: ctx.shade.fill }, border: { left: { style: BorderStyle.SINGLE, size: 24, color: ctx.shade.color, space: 8 } }, indent: { left: 240, right: 120 } }
        : ctx.quote
          ? { border: { left: { style: BorderStyle.SINGLE, size: 18, color: "818CF8", space: 10 } }, indent: { left: 360 } }
          : {};
      switch (n.type) {
        case "paragraph":
          return [new Paragraph({ children: runs(n.content, ctx.quote ? { italics: true } : {}), alignment: align(n.attrs?.textAlign), spacing: { after: 120 }, ...frame })];
        case "heading": {
          const lv = Number(n.attrs?.level ?? 1);
          return [new Paragraph({ heading: lv === 1 ? HeadingLevel.HEADING_1 : lv === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3, children: runs(n.content), alignment: align(n.attrs?.textAlign), ...frame })];
        }
        case "bulletList":
        case "orderedList": {
          const ref = n.type === "bulletList" ? "bullets" : "numbers";
          const instance = n.type === "orderedList" ? ++orderedInstance : 0;
          const level = ctx.list ? (ctx.level ?? 0) + 1 : 0;
          return (n.content ?? []).flatMap((item) => {
            const [first, ...rest] = item.content ?? [];
            const head = first?.type === "paragraph" ? [new Paragraph({ children: runs(first.content), numbering: { reference: ref, level: Math.min(level, 5), instance }, alignment: align(first.attrs?.textAlign), ...frame })] : blocks(first ? [first] : [], { ...ctx, level, list: { ref, instance } });
            return [...head, ...blocks(rest, { ...ctx, level, list: { ref, instance } })];
          });
        }
        case "taskList": {
          const level = ctx.list ? (ctx.level ?? 0) + 1 : 0;
          return (n.content ?? []).flatMap((item) => {
            const [first, ...rest] = item.content ?? [];
            const box = new TextRun({ text: item.attrs?.checked ? "☑ " : "☐ ", font: "Segoe UI Symbol" });
            return [
              new Paragraph({ children: [box, ...runs(first?.content, item.attrs?.checked ? { color: "6B7280" } : {})], indent: { left: 360 * (level + 1), hanging: 280 }, ...frame }),
              ...blocks(rest, { ...ctx, level, list: { ref: "tasks", instance: 0 } }),
            ];
          });
        }
        case "blockquote":
          return blocks(n.content, { ...ctx, quote: true });
        case "callout": {
          const c = CALLOUT[String(n.attrs?.type ?? "tip")] ?? CALLOUT.tip;
          const shade = { fill: c.fill, color: c.color };
          return [
            new Paragraph({ children: [new TextRun({ text: c.label.toUpperCase(), bold: true, color: c.color, size: 18 })], spacing: { before: 120, after: 40 }, shading: { type: ShadingType.CLEAR, color: "auto", fill: c.fill }, border: { left: { style: BorderStyle.SINGLE, size: 24, color: c.color, space: 8 } }, indent: { left: 240, right: 120 } }),
            ...blocks(n.content, { ...ctx, shade }),
          ];
        }
        case "codeBlock":
          return blockText(n)
            .split("\n")
            .map((line) => new Paragraph({ children: [new TextRun({ text: line || " ", font: "Consolas", size: 19 })], shading: { type: ShadingType.CLEAR, color: "auto", fill: "F3F4F6" }, spacing: { after: 0 }, indent: { left: 120, right: 120 } }));
        case "horizontalRule":
          return [new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "D1D5DB", space: 1 } }, spacing: { after: 160 } })];
        case "image": {
          const img = images.get(String(n.attrs?.src ?? ""));
          if (!img) return [new Paragraph({ children: [new TextRun({ text: "[immagine non disponibile]", italics: true, color: "9CA3AF" })] })];
          const box0 = imageBox(img, n.attrs?.width);
          const k = Math.min(1, (ctx.maxW ?? PAGE_PX) / box0.width);
          const box = { width: Math.round(box0.width * k), height: Math.round(box0.height * k) };
          return [new Paragraph({ alignment: align(n.attrs?.align), children: [new ImageRun({ type: img.type, data: img.data, transformation: box })], spacing: { after: 160 } })];
        }
        case "details": {
          const summary = n.content?.find((c) => c.type === "detailsSummary");
          const body = n.content?.find((c) => c.type === "detailsContent");
          return [new Paragraph({ children: [new TextRun({ text: "▸ ", bold: true }), ...runs(summary?.content, { bold: true })] }), ...blocks(body?.content, { ...ctx, level: (ctx.level ?? 0) + 1 })];
        }
        case "table": {
          const rows = (n.content ?? []).map(
            (r) =>
              new TableRow({
                children: (r.content ?? []).map(
                  (cell) =>
                    new TableCell({
                      children: blocks(cell.content, { maxW: PAGE_PX / Math.max(1, (r.content ?? []).length) - 16 }).filter((x) => x instanceof Paragraph) as InstanceType<typeof Paragraph>[],
                      shading: cell.type === "tableHeader" ? { type: ShadingType.CLEAR, color: "auto", fill: "F3F4F6" } : undefined,
                      columnSpan: Number(cell.attrs?.colspan ?? 1),
                      rowSpan: Number(cell.attrs?.rowspan ?? 1),
                      margins: { top: 60, bottom: 60, left: 100, right: 100 },
                    }),
                ),
              }),
          );
          return rows.length ? [new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }), new Paragraph({ children: [] })] : [];
        }
        default:
          return n.content ? blocks(n.content, ctx) : [];
      }
    });

  const level = (i: number, format: (typeof LevelFormat)[keyof typeof LevelFormat], text: string) => ({ level: i, format, text, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360 * (i + 1), hanging: 280 } } } });
  const file = new d.Document({
    creator: "Personal Hub",
    title,
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    numbering: {
      config: [
        { reference: "bullets", levels: [0, 1, 2, 3, 4, 5].map((i) => level(i, LevelFormat.BULLET, ["•", "◦", "▪"][i % 3])) },
        { reference: "numbers", levels: [0, 1, 2, 3, 4, 5].map((i) => level(i, [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][i % 3], `%${i + 1}.`)) },
      ],
    },
    sections: [{ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children: [new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: title || "Senza titolo" })] }), ...blocks(doc.content)] }],
  });
  return Packer.toBlob(file);
}

// ------------------------------------------------------------------ PDF

/** I caratteri inclusi nel PDF non hanno le emoji: si tolgono per non lasciare quadratini vuoti. */
const noEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "");

export async function noteToPdf(title: string, doc: PMNode): Promise<Blob> {
  const pdfMake = ((await import("pdfmake/build/pdfmake")) as unknown as { default: Record<string, unknown> }).default as {
    addVirtualFileSystem(v: unknown): void;
    createPdf(d: unknown): { getBlob(): Promise<Blob> };
  };
  const vfs = ((await import("pdfmake/build/vfs_fonts")) as unknown as { default: unknown }).default;
  pdfMake.addVirtualFileSystem(vfs);
  const images = await loadAllImages(doc);
  const PT = 0.75; // px → pt
  type C = Record<string, unknown> | string;

  const runs = (nodes: PMNode[] | undefined, base: Record<string, unknown> = {}): C[] =>
    (nodes ?? []).flatMap<C>((n) => {
      if (n.type === "hardBreak") return ["\n"];
      if (n.type === "noteLink") return [{ text: linkTitle(n), color: "#4F46E5", decoration: "underline" } as C];
      if (n.type !== "text" || !n.text) return [];
      const m = n.marks;
      const ts = markOf(m, "textStyle")?.attrs ?? {};
      const hl = markOf(m, "highlight");
      const link = markOf(m, "link");
      const deco = [markOf(m, "underline") || link ? "underline" : null, markOf(m, "strike") ? "lineThrough" : null].filter(Boolean);
      return [
        {
          ...base,
          text: noEmoji(n.text),
          bold: !!markOf(m, "bold") || !!base.bold,
          italics: !!markOf(m, "italic") || !!base.italics,
          decoration: deco.length ? (deco.length === 1 ? deco[0] : deco) : undefined,
          color: hex(ts.color) ? `#${hex(ts.color)}` : link ? "#2563EB" : base.color,
          background: hl ? `#${hex(hl.attrs?.color) ?? "FEF08A"}` : markOf(m, "code") ? "#F3F4F6" : undefined,
          fontSize: px(ts.fontSize) ? px(ts.fontSize)! * PT : base.fontSize,
          sup: !!markOf(m, "superscript") || undefined,
          sub: !!markOf(m, "subscript") || undefined,
          link: link ? String(link.attrs?.href ?? "") : undefined,
        },
      ];
    });

  const checkbox = (checked: boolean) => ({
    canvas: [
      { type: "rect", x: 0, y: 2, w: 8, h: 8, r: 1.5, lineWidth: 0.8, lineColor: "#6B7280" },
      ...(checked
        ? [
            { type: "polyline", lineWidth: 1.2, lineColor: "#16A34A", points: [{ x: 1.6, y: 6 }, { x: 3.4, y: 8 }, { x: 6.8, y: 3.6 }] },
          ]
        : []),
    ],
    width: 12,
  });

  const boxed = (stack: C[], color: string, fill?: string) => ({
    table: { widths: ["*"], body: [[{ stack, fillColor: fill }]] },
    layout: { hLineWidth: () => 0, vLineWidth: (i: number) => (i === 0 ? 3 : 0), vLineColor: () => color, paddingLeft: () => 10, paddingRight: () => 8, paddingTop: () => 6, paddingBottom: () => 6 },
    margin: [0, 4, 0, 10],
  });

  const blocks = (nodes: PMNode[] | undefined, maxW = PAGE_PX * PT): C[] =>
    (nodes ?? []).flatMap<C>((n) => {
      switch (n.type) {
        case "paragraph":
          return [{ text: n.content?.length ? runs(n.content) : " ", alignment: n.attrs?.textAlign ?? "left", margin: [0, 0, 0, 6] }];
        case "heading": {
          const lv = Number(n.attrs?.level ?? 1);
          return [{ text: runs(n.content), fontSize: [0, 20, 16, 13][lv] ?? 13, bold: true, alignment: n.attrs?.textAlign ?? "left", margin: [0, lv === 1 ? 14 : 10, 0, 6] }];
        }
        case "bulletList":
        case "orderedList":
          return [{ [n.type === "bulletList" ? "ul" : "ol"]: (n.content ?? []).map((item) => ({ stack: blocks(item.content) })), margin: [0, 0, 0, 6] }];
        case "taskList":
          return (n.content ?? []).map((item) => {
            const [first, ...rest] = item.content ?? [];
            return { columns: [checkbox(!!item.attrs?.checked), { stack: [{ text: runs(first?.content, item.attrs?.checked ? { color: "#6B7280", decoration: "lineThrough" } : {}) }, ...blocks(rest)] }], columnGap: 4, margin: [0, 0, 0, 4] };
          });
        case "blockquote":
          return [boxed(blocks(n.content).map((b) => (typeof b === "object" ? { ...b, italics: true } : b)), "#818CF8")];
        case "callout": {
          const c = CALLOUT[String(n.attrs?.type ?? "tip")] ?? CALLOUT.tip;
          return [boxed([{ text: c.label.toUpperCase(), bold: true, color: `#${c.color}`, fontSize: 8.5, margin: [0, 0, 0, 3] }, ...blocks(n.content)], `#${c.color}`, `#${c.fill}`)];
        }
        case "codeBlock":
          return [{ table: { widths: ["*"], body: [[{ text: blockText(n), fontSize: 8.5, preserveLeadingSpaces: true, fillColor: "#F3F4F6" }]] }, layout: "noBorders", margin: [0, 2, 0, 10] }];
        case "horizontalRule":
          return [{ canvas: [{ type: "line", x1: 0, y1: 4, x2: PAGE_PX * PT, y2: 4, lineWidth: 0.6, lineColor: "#D1D5DB" }], margin: [0, 4, 0, 10] }];
        case "image": {
          const img = images.get(String(n.attrs?.src ?? ""));
          if (!img) return [{ text: "[immagine non disponibile]", italics: true, color: "#9CA3AF" }];
          const box = imageBox(img, n.attrs?.width);
          return [{ image: img.dataUrl, width: Math.min(box.width * PT, maxW), alignment: n.attrs?.align ?? "left", margin: [0, 2, 0, 10] }];
        }
        case "details": {
          const summary = n.content?.find((c) => c.type === "detailsSummary");
          const body = n.content?.find((c) => c.type === "detailsContent");
          return [{ text: [{ text: "▸ ", bold: true }, ...runs(summary?.content, { bold: true })], margin: [0, 0, 0, 4] }, { stack: blocks(body?.content), margin: [12, 0, 0, 0] }];
        }
        case "table": {
          const nCols = Math.max(1, ...(n.content ?? []).map((r) => (r.content ?? []).length));
          const cellW = Math.max(30, maxW / nCols - 12);
          const rows = (n.content ?? []).map((r) => (r.content ?? []).map((cell) => ({ stack: blocks(cell.content, cellW).map((b) => (cell.type === "tableHeader" && typeof b === "object" ? { ...b, bold: true } : b)), fillColor: cell.type === "tableHeader" ? "#F3F4F6" : undefined, bold: cell.type === "tableHeader", colSpan: Number(cell.attrs?.colspan ?? 1) > 1 ? Number(cell.attrs?.colspan) : undefined })));
          if (!rows.length) return [];
          const cols = Math.max(...rows.map((r) => r.reduce((s, c) => s + (c.colSpan ?? 1), 0)));
          // pdfmake vuole celle segnaposto dopo una cella unita
          const body = rows.map((r) => {
            const out: unknown[] = [];
            r.forEach((c) => {
              out.push(c);
              for (let i = 1; i < (c.colSpan ?? 1); i++) out.push({});
            });
            while (out.length < cols) out.push({ text: "" });
            return out;
          });
          return [{ table: { headerRows: rows[0].some((c) => c.bold) ? 1 : 0, widths: Array(cols).fill("*"), body }, layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5, hLineColor: () => "#D1D5DB", vLineColor: () => "#D1D5DB", paddingLeft: () => 5, paddingRight: () => 5, paddingTop: () => 3, paddingBottom: () => 3 }, margin: [0, 2, 0, 10] }];
        }
        default:
          return n.content ? blocks(n.content) : [];
      }
    });

  const cleanTitle = noEmoji(title || "Senza titolo").trim() || "Senza titolo";
  const def = {
    info: { title: cleanTitle, creator: "Personal Hub" },
    pageSize: "A4",
    pageMargins: [57, 57, 57, 57],
    defaultStyle: { font: "Roboto", fontSize: 10.5, lineHeight: 1.25, color: "#111827" },
    content: [{ text: cleanTitle, fontSize: 24, bold: true, margin: [0, 0, 0, 14] }, ...blocks(doc.content)],
    footer: (page: number, pages: number) => ({ columns: [{ text: cleanTitle, color: "#9CA3AF", fontSize: 8 }, { text: `${page} / ${pages}`, alignment: "right", color: "#9CA3AF", fontSize: 8 }], margin: [57, 20, 57, 0] }),
  };
  return pdfMake.createPdf(def).getBlob();
}

/** Esporta una copia del PDF con le annotazioni "stampate" sopra; i commenti diventano note PDF vere (visibili in Acrobat, Edge, ecc.). */
import { BlendMode, degrees, LineCapStyle, PDFArray, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFString, rgb, StandardFonts, type PDFFont } from "pdf-lib";
import type { PdfAnnotation } from "../../core/types";

/** Geometria di una pagina com'è mostrata (scala 1), per convertire le coordinate normalizzate. */
export interface PageGeom {
  width: number;
  height: number;
  /** punto della vista (px a scala 1) → punto PDF, rotazione e cropbox comprese */
  toPdf: (x: number, y: number) => [number, number];
  rotation: number;
}

export function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex) ?? ["", "ff", "d4", "00"];
  return rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255);
}

/** I font standard PDF scrivono solo WinAnsi: i caratteri che non ci stanno diventano «?». */
function safeText(font: PDFFont, text: string): string {
  let out = "";
  for (const ch of text) {
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += ch === "\t" ? "  " : "?";
    }
  }
  return out;
}

function wrap(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      const next = line + word;
      if (line && font.widthOfTextAtSize(next.trimEnd(), size) > maxWidth) {
        lines.push(line.trimEnd());
        line = word.trimStart();
      } else line = next;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

function rectToPdf(g: PageGeom, r: { x: number; y: number; w: number; h: number }) {
  const [x1, y1] = g.toPdf(r.x * g.width, r.y * g.height);
  const [x2, y2] = g.toPdf((r.x + r.w) * g.width, (r.y + r.h) * g.height);
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
}

export async function exportAnnotatedPdf(original: ArrayBuffer, annotations: PdfAnnotation[], geoms: PageGeom[], author = "Personal Hub"): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(original, { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const pages = pdf.getPages();
  const rank = { cover: 0, highlight: 1, ink: 2, text: 3, comment: 4 } as const;
  for (const a of [...annotations].sort((x, y) => rank[x.type] - rank[y.type])) {
    const page = pages[a.page - 1];
    const g = geoms[a.page - 1];
    if (!page || !g) continue;
    const color = hexToRgb(a.color);
    if (a.type === "highlight") {
      for (const r of a.rects ?? (a.rect ? [a.rect] : [])) page.drawRectangle({ ...rectToPdf(g, r), color, opacity: 0.4, blendMode: BlendMode.Multiply });
    } else if (a.type === "cover" && a.rect) {
      page.drawRectangle({ ...rectToPdf(g, a.rect), color: hexToRgb(a.color || "#ffffff"), opacity: 1 });
    } else if (a.type === "ink" && a.points && a.points.length > 1) {
      const thickness = (a.width ?? 0.003) * g.width;
      const pts = a.points.map((p) => g.toPdf(p.x * g.width, p.y * g.height));
      for (let i = 1; i < pts.length; i++) page.drawLine({ start: { x: pts[i - 1][0], y: pts[i - 1][1] }, end: { x: pts[i][0], y: pts[i][1] }, thickness, color, lineCap: LineCapStyle.Round });
    } else if (a.type === "text" && a.rect && a.text) {
      const size = (a.size ?? 0.018) * g.height;
      const box = rectToPdf(g, a.rect);
      const lines = wrap(font, safeText(font, a.text), size, Math.max(box.width, size * 4));
      // primo rigo in alto a sinistra del riquadro, come a schermo
      const [lx, ly] = g.toPdf(a.rect.x * g.width, a.rect.y * g.height);
      lines.forEach((line, i) => {
        if (g.rotation === 0) page.drawText(line, { x: lx, y: ly - size * (i + 1) * 1.15 + size * 0.2, size, font, color });
        else {
          const [x, y] = g.toPdf(a.rect!.x * g.width, a.rect!.y * g.height + size * (i + 1) * 1.15 - size * 0.2);
          page.drawText(line, { x, y, size, font, color, rotate: degrees(g.rotation) });
        }
      });
    } else if (a.type === "comment" && a.rect) {
      // nota adesiva vera e propria
      const [x, y] = g.toPdf(a.rect.x * g.width, a.rect.y * g.height);
      const c = color;
      const annot = pdf.context.obj({
        Type: "Annot",
        Subtype: "Text",
        Rect: [x, y - 20, x + 20, y],
        Contents: PDFHexString.fromText(a.text ?? ""),
        T: PDFHexString.fromText(author),
        Name: "Comment",
        C: [c.red, c.green, c.blue],
        M: PDFString.fromDate(new Date(a.createdAt || Date.now())),
        F: PDFNumber.of(4),
        Open: false,
      });
      const ref = pdf.context.register(annot);
      const existing = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
      if (existing) existing.push(ref);
      else page.node.set(PDFName.of("Annots"), pdf.context.obj([ref]));
    }
  }
  return pdf.save();
}

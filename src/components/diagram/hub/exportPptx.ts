/** PowerPoint (.pptx) con forme native: ogni dispositivo, testo e collegamento resta modificabile. */
import type { OLine, OScene, OShape } from "./officeModel";

const PX = 96; // px per pollice

export async function sceneToPptx(scene: OScene): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  // la diapositiva prende le proporzioni del disegno (massimo 56 pollici per lato)
  const k = Math.min(1, 52 / (scene.width / PX), 52 / (scene.height / PX));
  const W = (scene.width / PX) * k;
  const H = (scene.height / PX) * k;
  pptx.defineLayout({ name: "DIAGRAMMA", width: Math.max(W, 1), height: Math.max(H, 1) });
  pptx.layout = "DIAGRAMMA";
  pptx.title = scene.title ?? "Diagramma";
  pptx.author = "Personal Hub";
  const slide = pptx.addSlide();
  slide.background = { color: "FFFFFF" };
  const X = (px: number) => ((px - scene.minX) / PX) * k;
  const Y = (px: number) => ((px - scene.minY) / PX) * k;
  const L = (px: number) => (px / PX) * k;
  const col = (c?: string) => (c ? c.replace("#", "").toUpperCase().slice(0, 6) : undefined);
  const pt = (px: number) => Math.max(0.25, px * 0.75 * k);

  const shapeType = (s: OShape) => {
    const T = pptx.ShapeType;
    switch (s.geom) {
      case "roundRect":
      case "pill":
        return T.roundRect;
      case "ellipse":
        return T.ellipse;
      case "diamond":
        return T.diamond;
      case "parallelogram":
        return T.parallelogram;
      case "document":
        return T.flowChartDocument;
      case "cylinder":
        return T.can;
      default:
        return T.rect;
    }
  };

  const addShape = (s: OShape) => {
    // pptxgenjs: raggio in pollici
    const radius = s.geom === "pill" ? L(Math.min(s.w, s.h) / 2) : s.geom === "roundRect" ? L(Math.min(s.radius ?? 8, Math.min(s.w, s.h) / 2)) : undefined;
    const common = {
      x: X(s.x),
      y: Y(s.y),
      w: L(s.w),
      h: L(s.h),
      fill: s.fill ? { color: col(s.fill) } : { type: "none" as const },
      line: s.line ? { color: col(s.line), width: pt(s.lineWidth ?? 1), dashType: s.dash ? ("dash" as const) : ("solid" as const) } : { type: "none" as const },
      rectRadius: radius,
      objectName: s.name,
    };
    if (s.text) {
      slide.addText(s.text, {
        ...common,
        shape: shapeType(s),
        fontFace: s.mono ? "Consolas" : "Segoe UI",
        fontSize: Math.max(4, s.fontSize! * k * 1.04),
        bold: !!s.bold,
        color: col(s.textColor),
        align: s.align ?? "center",
        valign: s.valign ?? "middle",
        margin: s.align === "left" ? [6 * k * 0.75, 8 * k * 0.75, 6 * k * 0.75, (8 + (s.indent ?? 0)) * k * 0.75] : 0,
        charSpacing: s.letterSpacing,
        fit: "none",
        wrap: true,
        paraSpaceAfter: 0,
      } as never);
    } else slide.addShape(shapeType(s), common as never);
  };

  const addLine = (l: OLine) => {
    const pts = l.points;
    if (pts.length < 2) return;
    const xs = pts.flatMap((p) => [p.x, p.q?.x ?? p.x, p.c?.x1 ?? p.x, p.c?.x2 ?? p.x]);
    const ys = pts.flatMap((p) => [p.y, p.q?.y ?? p.y, p.c?.y1 ?? p.y, p.c?.y2 ?? p.y]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const w = Math.max(Math.max(...xs) - x0, 0.5);
    const h = Math.max(Math.max(...ys) - y0, 0.5);
    const line = {
      color: col(l.color),
      width: pt(l.width),
      dashType: l.dash ? ("dash" as const) : ("solid" as const),
      beginArrowType: l.arrowStart ? ("triangle" as const) : undefined,
      endArrowType: l.arrowEnd ? ("triangle" as const) : undefined,
    };
    const rel = (vx: number, vy: number) => ({ x: L(vx - x0), y: L(vy - y0) });
    if (pts.length === 2 && !pts[1].q && !pts[1].c) {
      // linea semplice: si sposta e si allunga come in PowerPoint
      const [a, b] = pts;
      slide.addShape(pptx.ShapeType.line, { x: X(Math.min(a.x, b.x)), y: Y(Math.min(a.y, b.y)), w: L(Math.abs(b.x - a.x)) || 0.001, h: L(Math.abs(b.y - a.y)) || 0.001, flipH: b.x < a.x, flipV: b.y < a.y, line, objectName: "Collegamento" } as never);
      return;
    }
    const points = pts.map((p, i) => {
      const r = rel(p.x, p.y);
      if (i === 0) return { ...r, moveTo: true };
      if (p.q) {
        const c = rel(p.q.x, p.q.y);
        return { ...r, curve: { type: "quadratic" as const, x1: c.x, y1: c.y } };
      }
      if (p.c) {
        const c1 = rel(p.c.x1, p.c.y1);
        const c2 = rel(p.c.x2, p.c.y2);
        return { ...r, curve: { type: "cubic" as const, x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y } };
      }
      return r;
    });
    slide.addShape("custGeom" as never, { x: X(x0), y: Y(y0), w: L(w), h: L(h), points, line, fill: { type: "none" }, objectName: "Collegamento" } as never);
  };

  for (const it of scene.items) {
    if (it.t === "shape") addShape(it);
    else if (it.t === "line") addLine(it);
    else {
      const data = it.image ?? `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(it.svg!)))}`;
      // SVG nativo (in PowerPoint: tasto destro › Converti in forma) con PNG di riserva per le versioni vecchie
      const opts = { x: X(it.x), y: Y(it.y), w: L(it.w), h: L(it.h), altText: "icona" };
      slide.addImage({ ...opts, data } as never);
    }
  }
  return (await pptx.write({ outputType: "blob" })) as Blob;
}

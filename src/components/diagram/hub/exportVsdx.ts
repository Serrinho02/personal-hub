/**
 * Visio (.vsdx) scritto a mano: forme native con colori, testi e angoli arrotondati,
 * collegamenti 1-D incollati alle forme (seguono gli spostamenti), icone come immagini.
 */
import { strToU8, zipSync } from "fflate";
import type { OLine, OPoint, OScene, OShape } from "./officeModel";

const PX = 96;
const NS = 'xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xml:space="preserve"';
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => (Math.round(v * 1e6) / 1e6).toString();
const cellV = (name: string, v: string | number, extra = "") => `<Cell N="${name}" V="${typeof v === "number" ? n(v) : esc(v)}"${extra}/>`;

/** Campiona una curva per ottenere una spezzata. */
function flatten(points: OPoint[]): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  points.forEach((p, i) => {
    if (i === 0 || (!p.q && !p.c)) return void out.push({ x: p.x, y: p.y });
    const prev = points[i - 1];
    if (p.q) {
      // angolo arrotondato dei percorsi a gomito: il punto di controllo è lo spigolo
      out.push({ x: p.q.x, y: p.q.y }, { x: p.x, y: p.y });
      return;
    }
    const c = p.c!;
    for (let k = 1; k <= 12; k++) {
      const t = k / 12;
      const u = 1 - t;
      out.push({
        x: u * u * u * prev.x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * p.x,
        y: u * u * u * prev.y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * p.y,
      });
    }
  });
  // toglie i punti allineati (restano gli spigoli: Visio li arrotonda con la cella Rounding)
  return out.filter((p, i, a) => {
    if (i === 0 || i === a.length - 1) return true;
    const q = a[i - 1];
    const r = a[i + 1];
    if (p.x === q.x && p.y === q.y) return false;
    return Math.abs((p.x - q.x) * (r.y - q.y) - (p.y - q.y) * (r.x - q.x)) > 0.01;
  });
}

export async function sceneToVsdx(scene: OScene, svgToPng: (svg: string, w: number, h: number) => Promise<string>): Promise<Blob> {
  const W = scene.width / PX;
  const H = scene.height / PX;
  const X = (px: number) => (px - scene.minX) / PX;
  const Y = (px: number) => H - (px - scene.minY) / PX; // Visio: origine in basso a sinistra
  const L = (px: number) => px / PX;
  const files: Record<string, Uint8Array> = {};
  const imgRels: string[] = [];
  const shapes: string[] = [];
  const connects: string[] = [];
  const idOf = new Map<string, number>();
  let next = 1;

  const textBlock = (s: OShape) => {
    if (!s.text) return "";
    return (
      `<Section N="Character"><Row IX="0">${cellV("Color", s.textColor ?? "#18181b")}${cellV("Size", (s.fontSize ?? 9) / 72, ' U="PT"')}${cellV("Style", s.bold ? 1 : 0)}${s.mono ? cellV("Font", "Consolas") : cellV("Font", "Segoe UI")}${s.letterSpacing ? cellV("Letterspace", s.letterSpacing / 72, ' U="PT"') : ""}</Row></Section>` +
      `<Section N="Paragraph"><Row IX="0">${cellV("HorzAlign", s.align === "left" ? 0 : 1)}${cellV("SpLine", -1.1)}</Row></Section>` +
      `<Text>${esc(s.text)}</Text>`
    );
  };

  const geometry = (s: OShape, w: number, h: number) => {
    const noFill = s.fill ? 0 : 1;
    const noLine = s.line ? 0 : 1;
    const head = `<Section N="Geometry" IX="0">${cellV("NoFill", noFill)}${cellV("NoLine", noLine)}${cellV("NoShow", 0)}${cellV("NoSnap", 0)}`;
    const rel = (pts: [number, number][]) => pts.map(([x, y], i) => `<Row T="${i === 0 ? "RelMoveTo" : "RelLineTo"}" IX="${i + 1}">${cellV("X", x)}${cellV("Y", y)}</Row>`).join("");
    const abs = (pts: [number, number][]) => pts.map(([x, y], i) => `<Row T="${i === 0 ? "MoveTo" : "LineTo"}" IX="${i + 1}">${cellV("X", x)}${cellV("Y", y)}</Row>`).join("");
    switch (s.geom) {
      case "ellipse":
        return `${head}<Row T="Ellipse" IX="1">${cellV("X", w / 2)}${cellV("Y", h / 2)}${cellV("A", w)}${cellV("B", h / 2)}${cellV("C", w / 2)}${cellV("D", h)}</Row></Section>`;
      case "diamond":
        return head + rel([[0.5, 1], [1, 0.5], [0.5, 0], [0, 0.5], [0.5, 1]]) + "</Section>";
      case "parallelogram":
        return head + rel([[0.14, 1], [1, 1], [0.86, 0], [0, 0], [0.14, 1]]) + "</Section>";
      case "document": {
        const wave: [number, number][] = [];
        for (let k = 0; k <= 16; k++) {
          const t = k / 16;
          wave.push([1 - t, 0.12 + 0.07 * Math.sin(t * Math.PI * 2)]);
        }
        return head + rel([[0, 1], [1, 1], ...wave, [0, 1]]) + "</Section>";
      }
      case "cylinder": {
        const e = Math.min(0.12, 12 / (h * PX));
        const top: [number, number][] = [];
        const bot: [number, number][] = [];
        for (let k = 0; k <= 16; k++) {
          const a = (k / 16) * Math.PI;
          top.push([(1 - Math.cos(a)) / 2 * w, h - e * h + Math.sin(a) * e * h]);
          bot.push([(1 + Math.cos(a)) / 2 * w, e * h - Math.sin(a) * e * h]);
        }
        const ring: [number, number][] = top.map(([x, y]) => [x, h - e * h - (y - (h - e * h))]);
        return head + abs([...top, ...bot, top[0]]) + `</Section><Section N="Geometry" IX="1">${cellV("NoFill", 1)}${cellV("NoLine", noLine)}${cellV("NoShow", 0)}${cellV("NoSnap", 0)}` + abs(ring) + "</Section>";
      }
      default:
        return head + rel([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]) + "</Section>";
    }
  };

  const addShape = (s: OShape) => {
    const id = next++;
    if (s.nodeId && !idOf.has(s.nodeId)) idOf.set(s.nodeId, id);
    const w = L(s.w);
    const h = L(s.h);
    const rounding = s.geom === "pill" ? Math.min(w, h) / 2 : s.geom === "roundRect" ? L(s.radius ?? 8) : 0;
    shapes.push(
      `<Shape ID="${id}" NameU="${esc(s.name)}" Name="${esc(s.name)}" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">` +
        cellV("PinX", X(s.x) + w / 2) +
        cellV("PinY", Y(s.y) - h / 2) +
        cellV("Width", w) +
        cellV("Height", h) +
        `<Cell N="LocPinX" V="${n(w / 2)}" F="Width*0.5"/><Cell N="LocPinY" V="${n(h / 2)}" F="Height*0.5"/>` +
        cellV("Angle", 0) +
        cellV("FillForegnd", s.fill ?? "#ffffff") +
        cellV("FillPattern", s.fill ? 1 : 0) +
        cellV("LineColor", s.line ?? "#ffffff") +
        cellV("LinePattern", s.line ? (s.dash ? 2 : 1) : 0) +
        cellV("LineWeight", (s.lineWidth ?? 1) * 0.75 / 72, ' U="PT"') +
        (rounding ? cellV("Rounding", rounding) : "") +
        cellV("VerticalAlign", s.valign === "top" ? 0 : 1) +
        cellV("LeftMargin", s.align === "left" ? (8 + (s.indent ?? 0)) / PX : 0, ' U="PT"') +
        cellV("RightMargin", s.align === "left" ? 8 / PX : 0, ' U="PT"') +
        cellV("TopMargin", s.valign === "top" ? 6 / PX : 0, ' U="PT"') +
        cellV("BottomMargin", 0, ' U="PT"') +
        cellV("ShdwPattern", 0) +
        textBlock(s) +
        geometry(s, w, h) +
        `</Shape>`,
    );
  };

  const addLine = (l: OLine) => {
    const pts = flatten(l.points).map((p) => ({ x: X(p.x), y: Y(p.y) }));
    if (pts.length < 2) return;
    const id = next++;
    const b = pts[0];
    const e = pts[pts.length - 1];
    const dx = e.x - b.x;
    const dy = e.y - b.y;
    const len = Math.hypot(dx, dy) || 0.001;
    const ang = Math.atan2(dy, dx);
    // coordinate locali: origine nel punto iniziale, asse X verso il punto finale
    const local = pts.map((p) => {
      const vx = p.x - b.x;
      const vy = p.y - b.y;
      return { x: vx * Math.cos(-ang) - vy * Math.sin(-ang), y: vx * Math.sin(-ang) + vy * Math.cos(-ang) };
    });
    const from = l.from ? idOf.get(l.from) : undefined;
    const to = l.to ? idOf.get(l.to) : undefined;
    const glue = (_cell: string, sheet?: number) => (sheet ? ` F="_WALKGLUE(BegTrigger,EndTrigger,WalkPreference)"` : "");
    shapes.push(
      `<Shape ID="${id}" NameU="Dynamic connector" Name="Collegamento" Type="Shape" LineStyle="0" FillStyle="0" TextStyle="0">` +
        cellV("PinX", (b.x + e.x) / 2) +
        cellV("PinY", (b.y + e.y) / 2) +
        cellV("Width", len) +
        cellV("Height", 0) +
        cellV("LocPinX", len / 2) +
        cellV("LocPinY", 0) +
        cellV("Angle", ang) +
        `<Cell N="BeginX" V="${n(b.x)}"${glue("BeginX", from)}/>` +
        `<Cell N="BeginY" V="${n(b.y)}"${glue("BeginX", from)}/>` +
        `<Cell N="EndX" V="${n(e.x)}"${glue("EndX", to)}/>` +
        `<Cell N="EndY" V="${n(e.y)}"${glue("EndX", to)}/>` +
        (from ? `<Cell N="BegTrigger" V="2" F="_XFTRIGGER(Sheet.${from}!EventXFMod)"/>` : "") +
        (to ? `<Cell N="EndTrigger" V="2" F="_XFTRIGGER(Sheet.${to}!EventXFMod)"/>` : "") +
        cellV("ObjType", 2) +
        cellV("LineColor", l.color) +
        cellV("LineWeight", (l.width * 0.75) / 72, ' U="PT"') +
        cellV("LinePattern", l.dash ? 2 : 1) +
        cellV("BeginArrow", l.arrowStart ? 4 : 0) +
        cellV("EndArrow", l.arrowEnd ? 4 : 0) +
        cellV("BeginArrowSize", 1) +
        cellV("EndArrowSize", 1) +
        cellV("Rounding", l.straight ? 0 : 14 / PX) +
        cellV("ShapeRouteStyle", l.straight ? 16 : 1) +
        cellV("ConLineRouteExt", l.straight ? 1 : 2) +
        `<Section N="Geometry" IX="0">${cellV("NoFill", 1)}${cellV("NoLine", 0)}${cellV("NoShow", 0)}${cellV("NoSnap", 0)}` +
        local.map((p, i) => `<Row T="${i === 0 ? "MoveTo" : "LineTo"}" IX="${i + 1}">${cellV("X", p.x)}${cellV("Y", p.y)}</Row>`).join("") +
        `</Section></Shape>`,
    );
    if (from) connects.push(`<Connect FromSheet="${id}" FromCell="BeginX" FromPart="9" ToSheet="${from}" ToCell="PinX" ToPart="3"/>`);
    if (to) connects.push(`<Connect FromSheet="${id}" FromCell="EndX" FromPart="12" ToSheet="${to}" ToCell="PinX" ToPart="3"/>`);
  };

  // le forme dei nodi prima dei collegamenti, per avere gli id da incollare; poi l'ordine originale
  const pre = new Map<string, number>();
  let tmp = 1;
  for (const it of scene.items) {
    if (it.t === "shape") {
      if (it.nodeId && !pre.has(it.nodeId)) pre.set(it.nodeId, tmp);
      tmp++;
    } else tmp++;
  }
  pre.forEach((v, k) => idOf.set(k, v));

  let img = 0;
  for (const it of scene.items) {
    if (it.t === "shape") addShape(it);
    else if (it.t === "line") addLine(it);
    else {
      const id = next++;
      const png = it.image ?? (await svgToPng(it.svg!, it.w * 4, it.h * 4));
      const data = Uint8Array.from(atob(png.split(",")[1] ?? ""), (c) => c.charCodeAt(0));
      img++;
      files[`visio/media/image${img}.png`] = data;
      imgRels.push(`<Relationship Id="rId${img}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${img}.png"/>`);
      const w = L(it.w);
      const h = L(it.h);
      shapes.push(
        `<Shape ID="${id}" NameU="Icona" Name="Icona" Type="Foreign" LineStyle="0" FillStyle="0" TextStyle="0">` +
          cellV("PinX", X(it.x) + w / 2) +
          cellV("PinY", Y(it.y) - h / 2) +
          cellV("Width", w) +
          cellV("Height", h) +
          cellV("LocPinX", w / 2) +
          cellV("LocPinY", h / 2) +
          cellV("ImgOffsetX", 0) +
          cellV("ImgOffsetY", 0) +
          cellV("ImgWidth", w) +
          cellV("ImgHeight", h) +
          cellV("LinePattern", 0) +
          cellV("FillPattern", 0) +
          `<ForeignData ForeignType="Bitmap" CompressionType="PNG"><Rel r:id="rId${img}"/></ForeignData></Shape>`,
      );
    }
  }

  const page = `<?xml version="1.0" encoding="utf-8"?><PageContents ${NS}><Shapes>${shapes.join("")}</Shapes>${connects.length ? `<Connects>${connects.join("")}</Connects>` : ""}</PageContents>`;
  const title = esc(scene.title ?? "Diagramma");
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const put = (path: string, xml: string) => (files[path] = strToU8(xml));
  put(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/visio/document.xml" ContentType="application/vnd.ms-visio.drawing.main+xml"/><Override PartName="/visio/pages/pages.xml" ContentType="application/vnd.ms-visio.pages+xml"/><Override PartName="/visio/pages/page1.xml" ContentType="application/vnd.ms-visio.page+xml"/><Override PartName="/visio/windows.xml" ContentType="application/vnd.ms-visio.windows+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`,
  );
  put(
    "_rels/.rels",
    `<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.microsoft.com/visio/2010/relationships/document" Target="visio/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`,
  );
  put(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="utf-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${title}</dc:title><dc:creator>Personal Hub</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>`,
  );
  put("docProps/app.xml", `<?xml version="1.0" encoding="utf-8"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Visio</Application><Template></Template></Properties>`);
  put(
    "visio/document.xml",
    `<?xml version="1.0" encoding="utf-8"?><VisioDocument ${NS}><DocumentSettings TopPage="0" DefaultTextStyle="0" DefaultLineStyle="0" DefaultFillStyle="0" DefaultGuideStyle="0"><GlueSettings>9</GlueSettings><SnapSettings>65847</SnapSettings><SnapExtensions>34</SnapExtensions><SnapAngles/><DynamicGridEnabled>1</DynamicGridEnabled><ProtectStyles>0</ProtectStyles><ProtectShapes>0</ProtectShapes><ProtectMasters>0</ProtectMasters><ProtectBkgnds>0</ProtectBkgnds></DocumentSettings>` +
      `<Colors><ColorEntry IX="0" RGB="#000000"/><ColorEntry IX="1" RGB="#FFFFFF"/></Colors><FaceNames><FaceName NameU="Segoe UI" UnicodeRanges="-536859905 -1073711037 9 0" CharSets="536871423 0" Panose="2 11 5 2 4 2 4 2 2 3" Flags="357"/><FaceName NameU="Consolas" UnicodeRanges="-536869121 1073786111 1 0" CharSets="1610613151 0" Panose="2 11 6 9 2 2 4 3 2 4" Flags="261"/></FaceNames>` +
      `<StyleSheets><StyleSheet ID="0" NameU="No Style" Name="No Style">` +
      [
        cellV("EnableLineProps", 1),
        cellV("EnableFillProps", 1),
        cellV("EnableTextProps", 1),
        cellV("HideForApply", 0),
        cellV("LineWeight", 0.01041666666666667),
        cellV("LineColor", 0),
        cellV("LinePattern", 1),
        cellV("Rounding", 0),
        cellV("EndArrowSize", 2),
        cellV("BeginArrow", 0),
        cellV("EndArrow", 0),
        cellV("LineCap", 0),
        cellV("BeginArrowSize", 2),
        cellV("LineColorTrans", 0),
        cellV("CompoundType", 0),
        cellV("FillForegnd", 1),
        cellV("FillBkgnd", 0),
        cellV("FillPattern", 1),
        cellV("ShdwForegnd", 0),
        cellV("ShdwPattern", 0),
        cellV("FillForegndTrans", 0),
        cellV("FillBkgndTrans", 0),
        cellV("ShdwForegndTrans", 0),
        cellV("ShapeShdwType", 0),
        cellV("ShapeShdwOffsetX", 0),
        cellV("ShapeShdwOffsetY", 0),
        cellV("ShapeShdwObliqueAngle", 0),
        cellV("ShapeShdwScaleFactor", 1),
        cellV("ShapeShdwBlur", 0),
        cellV("ShapeShdwShow", 0),
        cellV("LeftMargin", 0),
        cellV("RightMargin", 0),
        cellV("TopMargin", 0),
        cellV("BottomMargin", 0),
        cellV("VerticalAlign", 1),
        cellV("TextBkgnd", 0),
        cellV("DefaultTabStop", 0.5),
        cellV("TextDirection", 0),
        cellV("TextBkgndTrans", 0),
        cellV("LockTextEdit", 0),
        cellV("LockVtxEdit", 0),
      ].join("") +
      `<Section N="Character"><Row IX="0">${cellV("Font", "Segoe UI")}${cellV("Color", 0)}${cellV("Style", 0)}${cellV("Case", 0)}${cellV("Pos", 0)}${cellV("FontScale", 1)}${cellV("Size", 0.1111111111111111)}</Row></Section>` +
      `<Section N="Paragraph"><Row IX="0">${cellV("IndFirst", 0)}${cellV("IndLeft", 0)}${cellV("IndRight", 0)}${cellV("SpLine", -1.2)}${cellV("SpBefore", 0)}${cellV("SpAfter", 0)}${cellV("HorzAlign", 1)}${cellV("Bullet", 0)}</Row></Section>` +
      `</StyleSheet></StyleSheets></VisioDocument>`,
  );
  put(
    "visio/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.microsoft.com/visio/2010/relationships/pages" Target="pages/pages.xml"/><Relationship Id="rId2" Type="http://schemas.microsoft.com/visio/2010/relationships/windows" Target="windows.xml"/></Relationships>`,
  );
  put(
    "visio/windows.xml",
    `<?xml version="1.0" encoding="utf-8"?><Windows ClientWidth="1600" ClientHeight="900" ${NS}><Window ID="0" WindowType="Drawing" WindowState="1073741824" WindowLeft="-8" WindowTop="-31" WindowWidth="1616" WindowHeight="939" ContainerType="Page" Page="0" ViewScale="-1" ViewCenterX="${n(W / 2)}" ViewCenterY="${n(H / 2)}"><ShowRulers>1</ShowRulers><ShowGrid>1</ShowGrid><ShowPageBreaks>0</ShowPageBreaks><ShowGuides>1</ShowGuides><ShowConnectionPoints>1</ShowConnectionPoints><GlueSettings>9</GlueSettings><SnapSettings>65847</SnapSettings><SnapExtensions>34</SnapExtensions><SnapAngles/><DynamicGridEnabled>1</DynamicGridEnabled><TabSplitterPos>0.5</TabSplitterPos></Window></Windows>`,
  );
  put(
    "visio/pages/pages.xml",
    `<?xml version="1.0" encoding="utf-8"?><Pages ${NS}><Page ID="0" NameU="${title}" Name="${title}" ViewScale="-1" ViewCenterX="${n(W / 2)}" ViewCenterY="${n(H / 2)}"><PageSheet LineStyle="0" FillStyle="0" TextStyle="0">${cellV("PageWidth", W)}${cellV("PageHeight", H)}${cellV("ShdwOffsetX", 0.125)}${cellV("ShdwOffsetY", -0.125)}${cellV("PageScale", 1, ' U="IN_F"')}${cellV("DrawingScale", 1, ' U="IN_F"')}${cellV("DrawingSizeType", 0)}${cellV("DrawingScaleType", 0)}${cellV("InhibitSnap", 0)}${cellV("PageLockReplace", 0, ' U="BOOL"')}${cellV("PageLockDuplicate", 0, ' U="BOOL"')}${cellV("UIVisibility", 0)}${cellV("ShdwType", 0)}${cellV("ShdwObliqueAngle", 0)}${cellV("ShdwScaleFactor", 1)}${cellV("DrawingResizeType", 1)}${cellV("PageShapeSplit", 1)}${cellV("RouteStyle", 1)}${cellV("LineJumpStyle", 0)}</PageSheet><Rel r:id="rId1"/></Page></Pages>`,
  );
  put(
    "visio/pages/_rels/pages.xml.rels",
    `<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.microsoft.com/visio/2010/relationships/page" Target="page1.xml"/></Relationships>`,
  );
  put("visio/pages/page1.xml", page);
  if (imgRels.length) put("visio/pages/_rels/page1.xml.rels", `<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${imgRels.join("")}</Relationships>`);
  const zipped = zipSync(files, { level: 6 });
  return new Blob([zipped as BlobPart], { type: "application/vnd.ms-visio.drawing" });
}

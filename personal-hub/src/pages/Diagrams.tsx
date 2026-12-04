import { blobToDataUrl } from "../components/diagram/types";
import { projectOptions } from "../core/projectTree";
import clsx from "clsx";
import { ArrowLeft, Check, ClipboardCopy, Copy, Download, FileDown, FileImage, FilePlus2, Loader2, MoreHorizontal, Network, NotebookPen, PenTool, Plus, Printer, Shapes, Trash2, Upload, Workflow, Presentation } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DrawioCanvas } from "../components/diagram/DrawioCanvas";
import { HubCanvas } from "../components/diagram/hub/HubCanvas";
import { EMPTY_HUB, FLOW_HUB, NETWORK_HUB } from "../components/diagram/hub/templates";
import type { CanvasHandle } from "../components/diagram/types";
import { Badge, Button, EmptyState, IconButton, Input, Menu, MenuItem, Select } from "../components/ui";
import { relativeDay, todayISO } from "../core/dates";
import { EMPTY_DIAGRAM, TEMPLATES } from "../core/diagramTemplates";
import { textToDoc, type PMNode } from "../core/markdown";
import { norm } from "../core/search";
import type { Diagram, DiagramEngine } from "../core/types";
import { asHubError, backend } from "../lib/backend";
import { list, useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";

// Excalidraw è grande: viene caricato solo quando serve
const ExcalidrawCanvas = lazy(() => import("../components/diagram/ExcalidrawCanvas"));

// ------------------------------------------------------------------ utilità

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const dataPart = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(",") + 1);
const safeName = (s: string) => (s || "diagramma").replace(/[<>:"/\\|?*]/g, "_").slice(0, 80);

export const ENGINE_INFO: Record<DiagramEngine, { label: string; short: string; icon: ReactNode; color: string; description: string }> = {
  hub: { label: "Editor moderno", short: "Moderno", icon: <Shapes size={14} />, color: "#6366f1", description: "Pulito e veloce: dispositivi di rete, forme di flusso, zone e collegamenti con etichette" },
  excalidraw: { label: "Excalidraw", short: "Excalidraw", icon: <PenTool size={14} />, color: "#a855f7", description: "Lavagna in stile disegnato a mano, con librerie di icone di rete" },
  drawio: { label: "draw.io", short: "draw.io", icon: <Workflow size={14} />, color: "#f97316", description: "Completo in stile Visio: forme Cisco, rack, AWS, Azure, più pagine e livelli" },
};

export function previewUrl(d: Diagram): string | null {
  if (!d.previewRev) return null;
  const url = backend().assetUrl(`attachments/${d.id}/preview.svg`);
  if (!url) return null;
  return url.startsWith("data:") ? url : `${url}?v=${d.previewRev}`;
}

function useDark() {
  const theme = useHub((s) => s.settings.theme);
  return theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
}

const STARTERS: { engine: DiagramEngine; id: string; title: string; description: string; make: () => Partial<Diagram> }[] = [
  { engine: "hub", id: "hub-empty", title: "Foglio vuoto", description: "Parti da zero", make: () => ({ scene: EMPTY_HUB }) },
  { engine: "hub", id: "hub-net", title: "Schema di rete", description: "Internet, firewall, DMZ, LAN, management", make: () => ({ scene: NETWORK_HUB, title: "Schema di rete" }) },
  { engine: "hub", id: "hub-flow", title: "Diagramma di flusso", description: "Inizio, attività, decisione, fine", make: () => ({ scene: FLOW_HUB, title: "Diagramma di flusso" }) },
  { engine: "excalidraw", id: "ex-empty", title: "Lavagna vuota", description: "Schizzi, idee, flussi veloci", make: () => ({ scene: { elements: [], appState: { viewBackgroundColor: "#ffffff" }, files: {} } }) },
  ...TEMPLATES.map((t) => ({ engine: "drawio" as const, id: "dio-" + t.id, title: t.id === "empty" ? "Foglio vuoto" : t.title, description: t.description, make: () => ({ xml: t.xml, ...(t.id !== "empty" ? { title: t.title } : {}) }) })),
];

// ------------------------------------------------------------------ galleria

export function NewDiagramMenu({ projectId, onCreated }: { projectId?: string; onCreated?: (d: Diagram) => void }) {
  const addDiagram = useHub((s) => s.addDiagram);
  const navigate = useUi((s) => s.navigate);
  return (
    <Menu
      align="right"
      width={330}
      trigger={(open) => (
        <Button variant="primary" onClick={open}>
          <Plus size={15} /> Nuovo diagramma
        </Button>
      )}
    >
      {(close) => (
        <div className="py-1">
          {(Object.keys(ENGINE_INFO) as DiagramEngine[]).map((engine) => (
            <div key={engine} className="mb-1">
              <div className="flex items-center gap-1.5 px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide" style={{ color: ENGINE_INFO[engine].color }}>
                {ENGINE_INFO[engine].icon}
                {ENGINE_INFO[engine].label}
              </div>
              <div className="px-2.5 pb-1 text-[11px] leading-snug text-faint">{ENGINE_INFO[engine].description}</div>
              {STARTERS.filter((s) => s.engine === engine).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={async () => {
                    close();
                    const d = await addDiagram({ title: "Nuovo diagramma", engine, projectId, ...s.make() });
                    if (d) (onCreated ? onCreated(d) : navigate({ page: "diagram", id: d.id }));
                  }}
                  className="flex w-full items-baseline gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-hover"
                >
                  <span className="text-[13px] font-medium">{s.title}</span>
                  <span className="truncate text-[11.5px] text-muted">{s.description}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </Menu>
  );
}

export function DiagramsGallery({ projectId }: { projectId?: string }) {
  const diagrams = useHub((s) => s.diagrams);
  const projects = useHub((s) => s.projects);
  const addDiagram = useHub((s) => s.addDiagram);
  const remove = useHub((s) => s.remove);
  const navigate = useUi((s) => s.navigate);
  const fileRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [engine, setEngine] = useState<"" | DiagramEngine>("");
  const today = todayISO();
  const items = useMemo(() => {
    const terms = norm(q).split(/\s+/).filter(Boolean);
    return list(diagrams)
      .filter((d) => !projectId || d.projectId === projectId)
      .filter((d) => !engine || d.engine === engine)
      .filter((d) => terms.every((t) => norm(`${d.title} ${d.description} ${d.tags.join(" ")}`).includes(t)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [diagrams, projectId, q, engine]);

  const importFile = async (file: File) => {
    const name = file.name.replace(/\.(drawio|xml|drawio\.xml|excalidraw|json)$/i, "");
    if (/\.vsdx$/i.test(file.name)) {
      toast("info", "Per i file Visio crea un diagramma draw.io vuoto e usa File › Importa da › Dispositivo dentro l'editor.");
      return;
    }
    const text = await file.text();
    let patch: Partial<Diagram> | null = null;
    if (/<mxfile|<mxGraphModel/.test(text)) patch = { engine: "drawio", xml: text };
    else {
      try {
        const j = JSON.parse(text);
        if (j?.type === "excalidraw") patch = { engine: "excalidraw", scene: { elements: j.elements ?? [], appState: { viewBackgroundColor: j.appState?.viewBackgroundColor ?? "#ffffff" }, files: j.files ?? {} } };
        else if (j?.type === "personalhub-diagram") patch = { engine: "hub", scene: { type: "personalhub-diagram", version: 1, nodes: j.nodes ?? [], edges: j.edges ?? [] }, title: j.title };
      } catch {
        /* non è JSON */
      }
    }
    if (!patch) {
      toast("error", "Formato non riconosciuto: sono supportati .drawio, .xml, .excalidraw e i diagrammi esportati da Personal Hub");
      return;
    }
    const d = await addDiagram({ title: name, projectId, ...patch });
    if (d) navigate({ page: "diagram", id: d.id });
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input placeholder="Cerca diagrammi" value={q} onChange={(e) => setQ(e.target.value)} className="w-64" />
        <Select value={engine} onChange={(e) => setEngine(e.target.value as "" | DiagramEngine)} className="w-44">
          <option value="">Tutti gli editor</option>
          {(Object.keys(ENGINE_INFO) as DiagramEngine[]).map((k) => (
            <option key={k} value={k}>
              {ENGINE_INFO[k].label}
            </option>
          ))}
        </Select>
        <div className="flex-1" />
        <Button onClick={() => fileRef.current?.click()} title="Importa .drawio, .xml, .excalidraw o un diagramma esportato da Personal Hub">
          <Upload size={14} /> Importa
        </Button>
        <NewDiagramMenu projectId={projectId} />
        <input
          ref={fileRef}
          type="file"
          accept=".drawio,.xml,.excalidraw,.json,.vsdx"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) importFile(f);
          }}
        />
      </div>
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line">
          <EmptyState
            icon={<Network size={28} />}
            title={q || engine ? "Nessun diagramma trovato" : "Nessun diagramma"}
            text="Scegli l'editor che preferisci: moderno (su misura), Excalidraw o draw.io. Esporti in PNG, SVG o nel formato dell'editor, copi negli appunti o inserisci in una pagina."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {items.map((d) => {
            const url = previewUrl(d);
            const p = d.projectId ? projects[d.projectId] : undefined;
            const info = ENGINE_INFO[d.engine];
            return (
              <div key={d.id} className="group overflow-hidden rounded-xl border border-line bg-panel transition-shadow hover:shadow-md">
                <button type="button" onClick={() => navigate({ page: "diagram", id: d.id })} className="relative flex h-44 w-full items-center justify-center border-b border-line bg-white p-3" aria-label={`Apri ${d.title}`}>
                  {url ? <img src={url} alt="" className="max-h-full max-w-full object-contain" draggable={false} /> : <Network size={34} className="text-slate-300" />}
                  <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold" style={{ color: info.color, background: `color-mix(in srgb, ${info.color} 12%, white)` }}>
                    {info.icon}
                    {info.short}
                  </span>
                </button>
                <div className="flex items-start gap-2 p-3">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => navigate({ page: "diagram", id: d.id })}>
                    <div className="truncate text-[13.5px] font-medium">{d.title}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted">
                      {p && !projectId && (
                        <Badge>
                          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
                          {p.name}
                        </Badge>
                      )}
                      modificato {relativeDay(d.updatedAt.slice(0, 10), today).toLowerCase()}
                    </div>
                  </button>
                  <Menu
                    align="right"
                    trigger={(open) => (
                      <IconButton title="Azioni" onClick={open} className="opacity-0 group-hover:opacity-100">
                        <MoreHorizontal size={15} />
                      </IconButton>
                    )}
                  >
                    {(close) => (
                      <>
                        <MenuItem
                          icon={<Copy size={14} />}
                          onClick={async () => {
                            close();
                            const c = await addDiagram({ title: `${d.title} (copia)`, engine: d.engine, xml: d.xml, scene: d.scene, projectId: d.projectId, tags: d.tags, description: d.description });
                            if (c) toast("success", "Diagramma duplicato");
                          }}
                        >
                          Duplica
                        </MenuItem>
                        <MenuItem danger icon={<Trash2 size={14} />} onClick={() => (close(), remove("diagrams", d.id, "Diagramma"))}>
                          Elimina
                        </MenuItem>
                      </>
                    )}
                  </Menu>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DiagramsPage() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="px-10 pb-5 pt-9">
        <h1 className="text-[28px] font-bold tracking-tight">Diagrammi</h1>
        <div className="mt-1 text-[13.5px] text-muted">Schemi di rete, flussi e disegni. Tre editor a scelta, tutti offline.</div>
      </div>
      <div className="px-10 pb-12">
        <DiagramsGallery />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ editor

export function DiagramEditorPage({ id }: { id: string }) {
  const diagram = useHub((s) => s.diagrams[id]);
  const projects = useHub((s) => s.projects);
  const notes = useHub((s) => s.notes);
  const updateDiagram = useHub((s) => s.updateDiagram);
  const remove = useHub((s) => s.remove);
  const navigate = useUi((s) => s.navigate);
  const dark = useDark();
  const canvas = useRef<CanvasHandle>(null);
  const [status, setStatus] = useState<"loading" | "saved" | "pending">("loading");
  const [title, setTitle] = useState(diagram?.title ?? "");
  const pending = useRef<Partial<Diagram> | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deleted = useRef(false);

  useEffect(() => setTitle(diagram?.title ?? ""), [diagram?.title]);

  const makePreview = useCallback(async () => {
    try {
      const svg = await canvas.current?.svg();
      if (!svg || deleted.current) return;
      await backend().writePreview(id, dataPart(svg));
      await useHub.getState().updateDiagram(id, { previewRev: Date.now() });
    } catch {
      /* anteprima non disponibile (es. diagramma vuoto): non blocca il salvataggio */
    }
  }, [id]);

  const flush = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const patch = pending.current;
    if (!patch || deleted.current) return;
    pending.current = null;
    await useHub.getState().updateDiagram(id, patch);
    setStatus("saved");
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(makePreview, 1500);
  }, [id, makePreview]);

  const onChange = useCallback(
    (patch: Partial<Diagram>) => {
      pending.current = { ...(pending.current ?? {}), ...patch };
      setStatus("pending");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(flush, 700);
    },
    [flush],
  );

  const onReady = useCallback(() => {
    setStatus((s) => (s === "loading" ? "saved" : s));
    if (!useHub.getState().diagrams[id]?.previewRev) setTimeout(makePreview, 1200);
  }, [id, makePreview]);

  // salva le modifiche in sospeso quando si esce dall'editor
  useEffect(
    () => () => {
      if (previewTimer.current) clearTimeout(previewTimer.current);
      if (pending.current && !deleted.current) useHub.getState().updateDiagram(id, pending.current);
    },
    [id],
  );

  const run = async (label: string, fn: () => Promise<unknown>) => {
    try {
      await flush();
      await fn();
    } catch (e) {
      toast("error", `${label}: ${asHubError(e).message}`);
    }
  };
  const name = () => safeName(useHub.getState().diagrams[id]?.title ?? "diagramma");

  const exportPng = () =>
    run("Esportazione PNG", async () => {
      const png = await canvas.current!.png(true);
      if (await backend().exportBinary(`${name()}.png`, dataPart(png), "png", "Immagine PNG")) toast("success", "PNG esportato");
    });
  const exportSvg = () =>
    run("Esportazione SVG", async () => {
      const svg = await canvas.current!.svg();
      if (await backend().exportBinary(`${name()}.svg`, dataPart(svg), "svg", "Immagine SVG")) toast("success", "SVG esportato");
    });
  const exportNative = () =>
    run("Esportazione", async () => {
      const n = await canvas.current!.native();
      if (await backend().exportBinary(`${name()}.${n.ext}`, utf8ToBase64(n.content), n.ext, n.label)) toast("success", "File esportato");
    });
  const exportOffice = (kind: "pptx" | "vsdx") =>
    run(kind === "pptx" ? "Esportazione PowerPoint" : "Esportazione Visio", async () => {
      const blob = await canvas.current!.office!(kind);
      const data = dataPart(await blobToDataUrl(blob));
      if (await backend().exportBinary(`${name()}.${kind}`, data, kind, kind === "pptx" ? "Presentazione PowerPoint" : "Disegno Visio")) toast("success", kind === "pptx" ? "PowerPoint esportato: ogni elemento è modificabile" : "Visio esportato: ogni elemento è modificabile");
    });
  const copyImage = () =>
    run("Copia", async () => {
      const png = await canvas.current!.png(false);
      const blob = await (await fetch(png)).blob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast("success", "Immagine copiata: incollala in Teams, Outlook o in un documento");
    });
  const print = () =>
    run("Stampa", async () => {
      const png = await canvas.current!.png(false);
      const f = document.createElement("iframe");
      f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
      const t = name().replace(/</g, "&lt;");
      f.srcdoc = `<!doctype html><html><head><title>${t}</title><style>@page{margin:12mm}body{margin:0;font-family:Segoe UI,sans-serif}h1{font-size:14pt;margin:0 0 8mm}img{max-width:100%;max-height:250mm}</style></head><body><h1>${t}</h1><img src="${png}"></body></html>`;
      f.onload = () => {
        f.contentWindow?.focus();
        f.contentWindow?.print();
        setTimeout(() => f.remove(), 60_000);
      };
      document.body.appendChild(f);
    });
  const insertInNote = (noteId: string | null) =>
    run("Inserimento", async () => {
      const png = await canvas.current!.png(false);
      const s = useHub.getState();
      const d = s.diagrams[id];
      let target = noteId;
      if (!target) {
        const created = await s.addNote({ title: d?.title ?? "Diagramma", projectId: d?.projectId, icon: "🗺️", body: `Diagramma: ${d?.title ?? ""}` });
        if (!created) return;
        target = created.id;
      }
      // l'immagine viene salvata tra gli allegati della pagina che la contiene
      const ref = await backend().saveImage(target, `${name()}.png`, dataPart(png), "image/png");
      const n = useHub.getState().notes[target];
      const doc = (n.doc ?? (n.body && noteId ? textToDoc(n.body) : { type: "doc", content: [] })) as PMNode;
      const image: PMNode = { type: "image", attrs: { src: ref } };
      const caption: PMNode = { type: "paragraph", content: [{ type: "text", text: `Diagramma: ${d?.title ?? ""}`, marks: [{ type: "italic" }] }] };
      await useHub.getState().updateNote(n.id, { doc: { ...doc, content: [...(doc.content ?? []), image, caption] } });
      toast("success", "Diagramma inserito nella pagina");
      navigate({ page: "notes", id: n.id });
    });

  if (!diagram) return <EmptyState title="Diagramma non trovato" action={<Button onClick={() => navigate({ page: "diagrams" })}>Torna ai diagrammi</Button>} />;
  const info = ENGINE_INFO[diagram.engine];
  const nativeLabel = diagram.engine === "drawio" ? "File draw.io (.drawio)" : diagram.engine === "excalidraw" ? "File Excalidraw (.excalidraw)" : "File Personal Hub (.json)";
  const recentNotes = list(notes)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 12);
  const props = { diagram, dark, onChange, onReady };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-line bg-panel px-3 py-2">
        <IconButton title="Torna ai diagrammi" onClick={() => navigate(diagram.projectId ? { page: "project", id: diagram.projectId } : { page: "diagrams" })} className="h-8 w-8">
          <ArrowLeft size={16} />
        </IconButton>
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ color: info.color, background: `color-mix(in srgb, ${info.color} 12%, var(--panel))` }} title={info.description}>
          {info.icon}
          {info.short}
        </span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title !== diagram.title && updateDiagram(id, { title: title.trim() })}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="h-8 w-72 rounded-md bg-transparent px-2 text-[14px] font-semibold outline-none hover:bg-hover focus:bg-panel-2"
          aria-label="Titolo del diagramma"
        />
        <Select value={diagram.projectId ?? ""} onChange={(e) => updateDiagram(id, { projectId: e.target.value || undefined })} className="h-8 w-52 text-[12.5px]">
          <option value="">Nessun progetto</option>
          {projectOptions(projects, (p) => p.status !== "archived" || p.id === diagram.projectId).map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
        <span className={clsx("ml-1 flex items-center gap-1 text-[11.5px]", status === "saved" ? "text-ok" : "text-muted")}>
          {status === "loading" && (
            <>
              <Loader2 size={12} className="animate-spin" /> Caricamento editor…
            </>
          )}
          {status === "saved" && (
            <>
              <Check size={12} /> Salvato
            </>
          )}
          {status === "pending" && "Salvataggio…"}
        </span>
        <div className="flex-1" />
        <Button onClick={copyImage} disabled={status === "loading"} title="Copia come immagine negli appunti">
          <ClipboardCopy size={14} /> Copia immagine
        </Button>
        <Menu
          align="right"
          width={290}
          trigger={(open) => (
            <Button variant="primary" onClick={open} disabled={status === "loading"}>
              <Download size={14} /> Esporta e condividi
            </Button>
          )}
        >
          {(close) => (
            <>
              <MenuItem icon={<FileImage size={14} />} hint="PNG" onClick={() => (close(), exportPng())}>
                {diagram.engine === "hub" ? "Immagine PNG" : "Immagine PNG (modificabile)"}
              </MenuItem>
              <MenuItem icon={<FileImage size={14} />} hint="SVG" onClick={() => (close(), exportSvg())}>
                Immagine vettoriale SVG
              </MenuItem>
              {diagram.engine === "hub" && (
                <>
                  <MenuItem icon={<Presentation size={14} />} hint="PPTX" onClick={() => (close(), exportOffice("pptx"))}>
                    PowerPoint modificabile
                  </MenuItem>
                  <MenuItem icon={<Shapes size={14} />} hint="VSDX" onClick={() => (close(), exportOffice("vsdx"))}>
                    Visio modificabile
                  </MenuItem>
                </>
              )}
              <MenuItem icon={<FileDown size={14} />} onClick={() => (close(), exportNative())}>
                {nativeLabel}
              </MenuItem>
              <MenuItem icon={<Printer size={14} />} hint="PDF" onClick={() => (close(), print())}>
                Stampa o salva come PDF
              </MenuItem>
              <div className="my-1 border-t border-line" />
              <div className="px-2 pb-1 pt-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Inserisci in una pagina</div>
              <MenuItem icon={<FilePlus2 size={14} />} onClick={() => (close(), insertInNote(null))}>
                Nuova pagina con il diagramma
              </MenuItem>
              <div className="max-h-48 overflow-y-auto">
                {recentNotes.map((n) => (
                  <MenuItem key={n.id} icon={<NotebookPen size={14} />} onClick={() => (close(), insertInNote(n.id))}>
                    {n.icon ?? ""} {n.title || "Senza titolo"}
                  </MenuItem>
                ))}
              </div>
            </>
          )}
        </Menu>
        <Menu
          align="right"
          trigger={(open) => (
            <IconButton title="Altre azioni" onClick={open} className="h-8 w-8">
              <MoreHorizontal size={16} />
            </IconButton>
          )}
        >
          {(close) => (
            <MenuItem
              danger
              icon={<Trash2 size={14} />}
              onClick={() => {
                close();
                deleted.current = true;
                pending.current = null;
                remove("diagrams", id, "Diagramma");
                navigate({ page: "diagrams" });
              }}
            >
              Elimina diagramma
            </MenuItem>
          )}
        </Menu>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {diagram.engine === "drawio" && <DrawioCanvas ref={canvas} {...props} />}
        {diagram.engine === "hub" && <HubCanvas ref={canvas} {...props} />}
        {diagram.engine === "excalidraw" && (
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center text-muted">
                <Loader2 className="animate-spin" />
              </div>
            }
          >
            <ExcalidrawCanvas ref={canvas} {...props} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

export { EMPTY_DIAGRAM };

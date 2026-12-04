import "@excalidraw/excalidraw/index.css";
import { Excalidraw, exportToBlob, exportToSvg, getSceneVersion, serializeAsJSON } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types";
import { forwardRef, useImperativeHandle, useMemo, useRef } from "react";
import library from "./libraries/network.excalidrawlib.json";
import { blobToDataUrl, svgToDataUrl, type CanvasHandle, type CanvasProps } from "./types";

// Font serviti localmente (copiati in public/excalidraw): nessuna richiesta a CDN esterni
(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = new URL("excalidraw/", document.baseURI).href;

type Scene = { elements?: unknown[]; appState?: Record<string, unknown>; files?: Record<string, unknown> };

/** Excalidraw: lavagna con stile a mano libera o pulito, librerie di icone di rete incluse. */
const ExcalidrawCanvas = forwardRef<CanvasHandle, CanvasProps>(function ExcalidrawCanvas({ diagram, dark, onChange, onReady }, ref) {
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const version = useRef(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cb = useRef({ onChange, onReady });
  cb.current = { onChange, onReady };

  const initialData = useMemo<ExcalidrawInitialDataState>(() => {
    const s = (diagram.scene ?? {}) as Scene;
    return {
      elements: (s.elements ?? []) as ExcalidrawInitialDataState["elements"],
      appState: { viewBackgroundColor: "#ffffff", ...(s.appState ?? {}), collaborators: new Map() } as ExcalidrawInitialDataState["appState"],
      files: (s.files ?? {}) as ExcalidrawInitialDataState["files"],
      libraryItems: (library as unknown as { libraryItems: ExcalidrawInitialDataState["libraryItems"] }).libraryItems,
      scrollToContent: true,
    };
  }, [diagram.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = () => {
    const a = api.current!;
    return { elements: a.getSceneElements(), appState: a.getAppState(), files: a.getFiles() };
  };

  useImperativeHandle(ref, () => ({
    png: async (editable) => {
      const { elements, appState, files } = current();
      const blob = await exportToBlob({ elements, files, mimeType: "image/png", exportPadding: 16, appState: { ...appState, exportBackground: true, exportEmbedScene: !!editable, exportWithDarkMode: false, exportScale: 2 } });
      return blobToDataUrl(blob);
    },
    svg: async () => {
      const { elements, appState, files } = current();
      const svg = await exportToSvg({ elements, files, exportPadding: 16, appState: { ...appState, exportBackground: true, exportEmbedScene: true, exportWithDarkMode: false } });
      return svgToDataUrl(new XMLSerializer().serializeToString(svg));
    },
    native: async () => {
      const { elements, appState, files } = current();
      return { content: serializeAsJSON(elements, appState, files, "local"), ext: "excalidraw", label: "Disegno Excalidraw" };
    },
  }));

  return (
    <div className="excalidraw-host min-h-0 flex-1">
      <Excalidraw
        excalidrawAPI={(a) => {
          api.current = a;
          setTimeout(() => cb.current.onReady(), 0);
        }}
        initialData={initialData}
        theme={dark ? "dark" : "light"}
        langCode="it-IT"
        aiEnabled={false}
        UIOptions={{ canvasActions: { export: false, saveAsImage: false, saveToActiveFile: false, loadScene: false, toggleTheme: false } }}
        onChange={(elements, appState, files) => {
          const v = getSceneVersion(elements) + Object.keys(files).length * 1e9 + (appState.viewBackgroundColor === "#ffffff" ? 0 : 1);
          if (version.current === -1) {
            version.current = v;
            return;
          }
          if (v === version.current) return;
          version.current = v;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            const scene = JSON.parse(serializeAsJSON(elements, appState, files, "local"));
            cb.current.onChange({ scene });
          }, 400);
        }}
      />
    </div>
  );
});

export default ExcalidrawCanvas;

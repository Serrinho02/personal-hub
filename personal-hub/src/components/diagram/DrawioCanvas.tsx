import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { EMPTY_DIAGRAM } from "../../core/diagramTemplates";
import type { CanvasHandle, CanvasProps } from "./types";

/** Librerie di forme aperte di default: generali, flussi, rete, Cisco, rack. Le altre (AWS, Azure, Kubernetes…) da «Altre forme». */
const DRAWIO_CONFIG = {
  defaultLibraries: "general;basic;arrows2;flowchart;network;network2;cisco19;cisco_safe;rack",
  defaultGridEnabled: true,
  defaultPageVisible: true,
};

/** draw.io offline in un iframe, controllato con il protocollo JSON di embed. */
export const DrawioCanvas = forwardRef<CanvasHandle, CanvasProps>(function DrawioCanvas({ diagram, dark, onChange, onReady }, ref) {
  const frame = useRef<HTMLIFrameElement>(null);
  const pending = useRef<{ resolve: (d: string) => void; reject: (e: Error) => void }[]>([]);
  const xmlRef = useRef(diagram.xml);
  const cb = useRef({ onChange, onReady });
  cb.current = { onChange, onReady };
  const titleRef = useRef(diagram.title);
  titleRef.current = diagram.title;

  const post = (msg: object) => frame.current?.contentWindow?.postMessage(JSON.stringify(msg), "*");
  const exportAs = (msg: object) =>
    new Promise<string>((resolve, reject) => {
      pending.current.push({ resolve, reject });
      post({ action: "export", border: 12, background: "#ffffff", ...msg });
      setTimeout(() => reject(new Error("L'editor non ha risposto all'esportazione")), 20000);
    });

  useImperativeHandle(ref, () => ({
    png: (editable) => exportAs({ format: editable ? "xmlpng" : "png", scale: 2 }),
    svg: () => exportAs({ format: "xmlsvg" }),
    native: async () => ({ content: xmlRef.current || EMPTY_DIAGRAM, ext: "drawio", label: "Diagramma draw.io" }),
  }));

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow || typeof ev.data !== "string") return;
      let m: { event?: string; xml?: string; data?: string };
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.event === "configure") post({ action: "configure", config: DRAWIO_CONFIG });
      else if (m.event === "init") post({ action: "load", xml: xmlRef.current || EMPTY_DIAGRAM, autosave: 1, title: titleRef.current });
      else if (m.event === "load") cb.current.onReady();
      else if (m.event === "autosave" && typeof m.xml === "string" && m.xml !== xmlRef.current) {
        xmlRef.current = m.xml;
        cb.current.onChange({ xml: m.xml });
      } else if (m.event === "export") pending.current.shift()?.resolve(m.data ?? "");
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const src = `drawio/index.html?embed=1&proto=json&spin=1&configure=1&libraries=1&noSaveBtn=1&noExitBtn=1&saveAndExit=0&lang=it&offline=1&stealth=1&ui=${dark ? "dark" : "kennedy"}&dark=${dark ? 1 : 0}`;
  return <iframe key={src} ref={frame} src={src} title={`Editor draw.io: ${diagram.title}`} className="min-h-0 w-full flex-1 border-0 bg-white" />;
});

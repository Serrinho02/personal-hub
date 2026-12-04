import type { Diagram } from "../../core/types";

export type CanvasStatus = "loading" | "ready";

/** Operazioni che ogni editor di diagrammi espone alla pagina (esportazioni e anteprima). */
export interface CanvasHandle {
  /** PNG come data URL; `editable` incorpora il diagramma nel file quando il formato lo consente. */
  png(editable?: boolean): Promise<string>;
  /** SVG come data URL. */
  svg(): Promise<string>;
  /** File nel formato nativo dell'editor. */
  native(): Promise<{ content: string; ext: string; label: string }>;
  /** PowerPoint o Visio con forme modificabili (solo editor moderno). */
  office?(kind: "pptx" | "vsdx"): Promise<Blob>;
}

export interface CanvasProps {
  diagram: Diagram;
  dark: boolean;
  /** Chiamato a ogni modifica; la pagina raggruppa e salva. */
  onChange(patch: Partial<Diagram>): void;
  onReady(): void;
}

export const svgToDataUrl = (svg: string) => `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;

export const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

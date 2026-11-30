import clsx from "clsx";
import { ImageUp, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { newId } from "../../../core/ids";
import type { CustomDeviceDef } from "../../../core/types";
import { useHub } from "../../../store/hub";
import { toast } from "../../../store/ui";
import { Button, Field, Input, Modal } from "../../ui";
import { COLORS, ICON_CHOICES } from "./catalog";

const MAX_SVG = 300 * 1024;

/** Legge un file immagine come data URL: gli SVG restano vettoriali, i bitmap vengono ridotti a 160 px. */
export async function readIcon(file: File): Promise<string> {
  const isSvg = file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg");
  if (isSvg) {
    if (file.size > MAX_SVG) throw new Error(`${file.name}: SVG troppo grande (max 300 KB)`);
    const text = await file.text();
    if (!/<svg[\s>]/i.test(text)) throw new Error(`${file.name}: non è un SVG valido`);
    return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text)))}`;
  }
  if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) throw new Error(`${file.name}: formato non supportato (usa SVG, PNG, JPG)`);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(`${file.name}: immagine non leggibile`));
      i.src = url;
    });
    const scale = Math.min(1, 160 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

const nameFromFile = (n: string) =>
  n
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());

export async function saveCustomDevices(list: CustomDeviceDef[]) {
  await useHub.getState().updateSettings({ customDevices: list });
}

/** Importa più icone in una volta (es. il pacchetto ufficiale di un vendor): un dispositivo per file. */
export async function importIcons(files: FileList | File[], vendor?: string) {
  const list = [...useHub.getState().settings.customDevices];
  let ok = 0;
  for (const f of Array.from(files)) {
    try {
      const image = await readIcon(f);
      list.push({ id: newId(), label: nameFromFile(f.name), vendor: vendor || undefined, color: "#64748b", image });
      ok++;
    } catch (e) {
      toast("error", e instanceof Error ? e.message : String(e));
    }
  }
  if (ok) {
    await saveCustomDevices(list);
    toast("success", ok === 1 ? "Dispositivo aggiunto" : `${ok} dispositivi aggiunti`);
  }
}

export function CustomDeviceDialog({ device, onClose }: { device: CustomDeviceDef | "new" | null; onClose: () => void }) {
  const initial: CustomDeviceDef = device && device !== "new" ? device : { id: "", label: "", color: "#64748b", icon: "server" };
  const [d, setD] = useState<CustomDeviceDef>(initial);
  const [key, setKey] = useState<CustomDeviceDef | "new" | null>(device);
  if (key !== device) {
    setKey(device);
    setD(initial);
  }
  const file = useRef<HTMLInputElement>(null);
  const save = async () => {
    if (!d.label.trim()) return toast("error", "Dai un nome al dispositivo");
    const list = useHub.getState().settings.customDevices;
    const item = { ...d, id: d.id || newId(), label: d.label.trim(), vendor: d.vendor?.trim() || undefined };
    await saveCustomDevices(d.id ? list.map((x) => (x.id === d.id ? item : x)) : [...list, item]);
    onClose();
  };
  const remove = async () => {
    await saveCustomDevices(useHub.getState().settings.customDevices.filter((x) => x.id !== d.id));
    onClose();
  };
  const Icon = d.icon ? ICON_CHOICES[d.icon] : undefined;
  return (
    <Modal
      open={!!device}
      onClose={onClose}
      title={d.id ? "Modifica dispositivo" : "Nuovo dispositivo"}
      width={500}
      footer={
        <>
          {d.id && (
            <Button variant="ghost" onClick={remove} className="mr-auto text-danger">
              <Trash2 size={14} /> Elimina
            </Button>
          )}
          <Button onClick={onClose}>Annulla</Button>
          <Button variant="primary" onClick={save}>
            Salva
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-[64px] w-[64px] shrink-0 items-center justify-center rounded-2xl border" style={{ background: d.image ? "#fff" : `color-mix(in srgb, ${d.color} 14%, var(--panel))`, borderColor: `color-mix(in srgb, ${d.color} 40%, var(--panel))`, color: d.color }}>
            {d.image ? <img src={d.image} alt="" className="h-11 w-11 object-contain" /> : Icon ? <Icon size={30} strokeWidth={1.7} /> : null}
          </div>
          <div className="grid flex-1 grid-cols-2 gap-2">
            <Field label="Nome">
              <Input autoFocus value={d.label} onChange={(e) => setD({ ...d, label: e.target.value })} placeholder="es. FortiGate 3201F" />
            </Field>
            <Field label="Produttore (facoltativo)">
              <Input value={d.vendor ?? ""} onChange={(e) => setD({ ...d, vendor: e.target.value })} placeholder="es. Fortinet" />
            </Field>
          </div>
        </div>
        <Field label="Colore">
          <div className="flex flex-wrap gap-1.5">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Colore ${c}`} onClick={() => setD({ ...d, color: c })} className={clsx("h-6 w-6 rounded-full", d.color === c && "ring-2 ring-offset-2 ring-offset-[var(--panel)]")} style={{ background: c, ["--tw-ring-color" as string]: c }} />
            ))}
            <input type="color" value={d.color} onChange={(e) => setD({ ...d, color: e.target.value })} title="Colore personalizzato" className="h-6 w-8 cursor-pointer rounded border border-line bg-transparent" />
          </div>
        </Field>
        <Field label="Icona" hint="Puoi importare le icone ufficiali che i vendor mettono a disposizione per gli schemi di rete (SVG o PNG).">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={() => file.current?.click()}>
                <ImageUp size={14} /> Importa immagine…
              </Button>
              {d.image && (
                <Button size="sm" variant="ghost" onClick={() => setD({ ...d, image: undefined, icon: d.icon ?? "server" })}>
                  Rimuovi immagine
                </Button>
              )}
              <input
                ref={file}
                type="file"
                accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try {
                    const image = await readIcon(f);
                    setD((x) => ({ ...x, image, label: x.label || nameFromFile(f.name) }));
                  } catch (err) {
                    toast("error", err instanceof Error ? err.message : String(err));
                  }
                }}
              />
            </div>
            <div className={clsx("grid grid-cols-9 gap-1", d.image && "opacity-40")}>
              {Object.entries(ICON_CHOICES).map(([k, I]) => (
                <button key={k} type="button" title={k} onClick={() => setD({ ...d, icon: k, image: undefined })} className={clsx("flex h-8 items-center justify-center rounded-md border", !d.image && d.icon === k ? "border-accent bg-accent-soft text-accent" : "border-transparent text-muted hover:bg-hover")}>
                  <I size={16} />
                </button>
              ))}
            </div>
          </div>
        </Field>
      </div>
    </Modal>
  );
}

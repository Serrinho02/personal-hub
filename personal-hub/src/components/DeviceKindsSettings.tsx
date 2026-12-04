import clsx from "clsx";
import { ArrowDown, ArrowUp, Lock, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { DEFAULT_DEVICE_KINDS, type DeviceKindDef } from "../core/devices";
import { list, useHub } from "../store/hub";
import { toast } from "../store/ui";
import { iconFor, KIND_ICONS } from "./DeviceIcons";
import { Button, IconButton, Input, Menu, Select } from "./ui";

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "categoria";

/** Scelta dell'icona: griglia a comparsa. */
function IconPicker({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const Icon = iconFor(value);
  return (
    <Menu
      width={300}
      trigger={(open) => (
        <button type="button" onClick={open} aria-label={`Icona di ${label}`} title="Cambia icona" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent hover:ring-2 hover:ring-accent/30">
          <Icon size={16} />
        </button>
      )}
    >
      {(close) => (
        <div className="grid grid-cols-7 gap-1 p-1" role="listbox" aria-label="Icone">
          {Object.entries(KIND_ICONS).map(([k, { icon: I, label: l }]) => (
            <button
              key={k}
              type="button"
              role="option"
              aria-selected={value === k}
              title={l}
              aria-label={l}
              onClick={() => (onChange(k), close())}
              className={clsx("flex h-9 w-9 items-center justify-center rounded-lg", value === k ? "bg-accent text-white" : "text-muted hover:bg-hover hover:text-text")}
            >
              <I size={16} />
            </button>
          ))}
        </div>
      )}
    </Menu>
  );
}

/** Impostazioni: categorie dei dispositivi dell'inventario. */
export function DeviceKindsSettings() {
  const kinds = useHub((s) => s.settings.deviceKinds);
  const update = useHub((s) => s.updateSettings);
  const devices = useHub((s) => s.devices);
  const count = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of list(devices)) m.set(d.kind, (m.get(d.kind) ?? 0) + 1);
    return m;
  }, [devices]);
  const [newLabel, setNewLabel] = useState("");
  const [newIcon, setNewIcon] = useState("servercog");
  const [removing, setRemoving] = useState<{ id: string; to: string } | null>(null);

  const save = (next: DeviceKindDef[]) => void update({ deviceKinds: next });
  const patch = (id: string, p: Partial<DeviceKindDef>) => save(kinds.map((k) => (k.id === id ? { ...k, ...p } : k)));
  const move = (i: number, dir: -1 | 1) => {
    const next = [...kinds];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  };
  const add = () => {
    const label = newLabel.trim();
    if (!label) return;
    if (kinds.some((k) => k.label.toLowerCase() === label.toLowerCase())) return toast("error", `La categoria «${label}» c'è già`);
    let id = slug(label);
    for (let n = 2; kinds.some((k) => k.id === id) || DEFAULT_DEVICE_KINDS.some((k) => k.id === id); n++) id = `${slug(label)}-${n}`;
    // le nuove vanno prima di «Altro», che resta in fondo
    const at = kinds.findIndex((k) => k.id === "other");
    const next = [...kinds];
    next.splice(at < 0 ? next.length : at, 0, { id, label, icon: newIcon });
    save(next);
    setNewLabel("");
    toast("success", `Categoria «${label}» aggiunta`);
  };
  const remove = async (id: string, to: string) => {
    const k = kinds.find((x) => x.id === id);
    const used = list(useHub.getState().devices).filter((d) => d.kind === id);
    for (const d of used) await useHub.getState().updateDevice(d.id, { kind: to });
    save(kinds.filter((x) => x.id !== id));
    setRemoving(null);
    toast("success", used.length ? `«${k?.label}» eliminata: ${used.length} dispositiv${used.length === 1 ? "o spostato" : "i spostati"} in «${kinds.find((x) => x.id === to)?.label}»` : `«${k?.label}» eliminata`);
  };
  const restore = () => {
    // predefinite nel loro ordine, poi le tue, «Altro» in fondo
    const mine = kinds.filter((k) => !DEFAULT_DEVICE_KINDS.some((d) => d.id === k.id));
    const defs = DEFAULT_DEVICE_KINDS.filter((d) => d.id !== "other");
    save([...defs, ...mine, DEFAULT_DEVICE_KINDS[DEFAULT_DEVICE_KINDS.length - 1]]);
    toast("success", "Categorie predefinite ripristinate (le tue restano)");
  };
  // categorie usate dai dispositivi ma non più in elenco
  const orphans = [...count.keys()].filter((id) => !kinds.some((k) => k.id === id));

  return (
    <div className="flex flex-col gap-1.5" aria-label="Categorie dei dispositivi">
      {kinds.map((k, i) => {
        const n = count.get(k.id) ?? 0;
        const isOther = k.id === "other";
        return (
          <div key={k.id} data-kind={k.id} className="group flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel px-2 py-1.5">
            <IconPicker value={k.icon} onChange={(icon) => patch(k.id, { icon })} label={k.label} />
            <Input
              defaultValue={k.label}
              key={k.label}
              aria-label={`Nome della categoria ${k.label}`}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== k.label) patch(k.id, { label: v });
                else e.target.value = k.label;
              }}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              className="h-9 max-w-[260px] flex-1"
            />
            <span className="w-28 text-[12px] tabular text-muted">{n ? `${n} dispositiv${n === 1 ? "o" : "i"}` : "nessun dispositivo"}</span>
            <span className="flex-1" />
            <IconButton title="Sposta su" onClick={() => move(i, -1)} disabled={i === 0}>
              <ArrowUp size={14} />
            </IconButton>
            <IconButton title="Sposta giù" onClick={() => move(i, 1)} disabled={i === kinds.length - 1}>
              <ArrowDown size={14} />
            </IconButton>
            {isOther ? (
              <span title="«Altro» non si può eliminare: accoglie i dispositivi delle categorie tolte" className="flex h-8 w-8 items-center justify-center text-faint">
                <Lock size={13} />
              </span>
            ) : (
              <IconButton title={`Elimina «${k.label}»`} onClick={() => (n ? setRemoving({ id: k.id, to: "other" }) : void remove(k.id, "other"))}>
                <Trash2 size={14} />
              </IconButton>
            )}
            {removing?.id === k.id && (
              <div role="group" aria-label="Elimina categoria" className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-red-500/[0.07] px-2 py-2 text-[12.5px]">
                <span>
                  Sposta i {n} dispositiv{n === 1 ? "o" : "i"} in
                </span>
                <Select value={removing.to} onChange={(e) => setRemoving({ id: k.id, to: e.target.value })} className="h-8 w-48" aria-label="Categoria di destinazione">
                  {kinds
                    .filter((x) => x.id !== k.id)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.label}
                      </option>
                    ))}
                </Select>
                <span className="flex-1" />
                <Button size="sm" onClick={() => setRemoving(null)}>
                  Annulla
                </Button>
                <Button size="sm" variant="danger" onClick={() => void remove(k.id, removing.to)}>
                  Elimina «{k.label}»
                </Button>
              </div>
            )}
          </div>
        );
      })}
      {orphans.length > 0 && (
        <p className="px-1 text-[12px] text-amber-600">
          {orphans.map((id) => `${count.get(id)} dispositivi hanno la categoria «${id}», che non esiste più`).join(" · ")}: li trovi nell'inventario sotto il loro vecchio nome.
        </p>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line px-2 py-1.5">
        <IconPicker value={newIcon} onChange={setNewIcon} label="nuova categoria" />
        <Input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="Nuova categoria, es. Load balancer, UPS, Telefono VoIP" aria-label="Nome della nuova categoria" className="h-9 max-w-[360px] flex-1" />
        <Button size="sm" variant="primary" onClick={add} disabled={!newLabel.trim()}>
          <Plus size={14} /> Aggiungi
        </Button>
        <span className="flex-1" />
        <Button size="sm" variant="ghost" onClick={restore} title="Rimette le categorie predefinite con nome e icona originali; quelle che hai creato restano">
          <RotateCcw size={13} /> Predefinite
        </Button>
      </div>
    </div>
  );
}

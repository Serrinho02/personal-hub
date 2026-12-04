import clsx from "clsx";
import { Braces, Download, FolderInput, FolderX, PencilLine, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { DEVICE_STATUS, kindLabel, type Device } from "../core/devices";
import { projectTree } from "../core/projectTree";
import { list, useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { KindIcon, useDeviceKinds } from "./DeviceIcons";
import { Button, Field, Input, Menu, MenuItem, Modal, Select, Textarea } from "./ui";

type Patch = Partial<Device>;

/** Applica le modifiche e offre «Annulla», che rimette i valori di prima. */
export async function applyBulk(devices: Device[], patchFor: (d: Device) => Patch | null, message: (n: number) => string) {
  const st = useHub.getState();
  const before: { id: string; prev: Patch }[] = [];
  for (const d of devices) {
    const patch = patchFor(d);
    if (!patch) continue;
    const keys = Object.keys(patch) as (keyof Device)[];
    if (keys.every((k) => JSON.stringify(d[k]) === JSON.stringify(patch[k]))) continue;
    const prev: Patch = {};
    for (const k of keys) (prev as Record<string, unknown>)[k] = d[k];
    await st.updateDevice(d.id, patch);
    before.push({ id: d.id, prev });
  }
  if (!before.length) {
    toast("info", "Nessuna modifica: i dispositivi avevano già questo valore");
    return 0;
  }
  toast("success", message(before.length), {
    label: "Annulla",
    run: async () => {
      for (const { id, prev } of before) if (useHub.getState().devices[id]) await useHub.getState().updateDevice(id, prev);
    },
  });
  return before.length;
}

/** Barra delle azioni sui dispositivi selezionati (in basso, sopra l'elenco). */
export function BulkBar({ selected, hidden, onClear, onExport }: { selected: Device[]; hidden: number; onClear: () => void; onExport: (kind: "csv" | "json") => void }) {
  const [editing, setEditing] = useState(false);
  const projects = useHub((s) => s.projects);
  const confirm = useUi((s) => s.confirm);
  const n = selected.length;
  const tree = useMemo(() => projectTree(projects, (p) => p.status !== "archived"), [projects]);
  const label = n === 1 ? "1 dispositivo" : `${n} dispositivi`;

  const move = (projectId: string | undefined) =>
    void applyBulk(selected, () => ({ projectId }), (k) => `${k === 1 ? "1 dispositivo spostato" : `${k} dispositivi spostati`} ${projectId ? `in «${projects[projectId]?.name}»` : "fuori dai progetti"}`);

  const remove = async () => {
    const names = selected.slice(0, 4).map((d) => d.name || d.mgmtIp || "senza nome");
    const more = n > 4 ? ` e altri ${n - 4}` : "";
    if (!(await confirm({ title: `Eliminare ${label}?`, message: `${names.join(", ")}${more} finiranno nel cestino. Puoi annullare subito dopo o ripristinarli dal cestino.`, confirmLabel: `Elimina ${label}`, danger: true }))) return;
    await useHub.getState().removeMany("devices", selected.map((d) => d.id), n === 1 ? "1 dispositivo" : `${n} dispositivi`);
    onClear();
  };

  return (
    <>
      <div role="toolbar" aria-label="Azioni sui dispositivi selezionati" className="anim-fade sticky bottom-3 z-20 mx-auto flex w-fit max-w-full flex-wrap items-center gap-1 rounded-2xl border border-line bg-panel/95 p-1.5 pl-3 shadow-[0_12px_32px_-12px_rgba(0,0,0,.35)] backdrop-blur">
        <span className="mr-1 text-[13px] font-semibold tabular" aria-live="polite">
          {n} selezionat{n === 1 ? "o" : "i"}
          {hidden > 0 && <span className="ml-1 font-normal text-muted">({hidden} nascost{hidden === 1 ? "o" : "i"} dai filtri)</span>}
        </span>
        <Button size="sm" onClick={() => setEditing(true)} title="Imposta lo stesso valore di un campo su tutti i selezionati">
          <PencilLine size={14} /> Modifica campo
        </Button>
        <Menu
          width={280}
          trigger={(open) => (
            <Button size="sm" onClick={open}>
              <FolderInput size={14} /> Sposta in progetto
            </Button>
          )}
        >
          {(close) => (
            <>
              {tree.map(({ project: p, depth }) => (
                <MenuItem key={p.id} onClick={() => (close(), move(p.id))}>
                  <span className="flex min-w-0 items-center gap-2" style={{ paddingLeft: depth * 12 }}>
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />
                    <span className="truncate">{p.name}</span>
                  </span>
                </MenuItem>
              ))}
              {tree.length > 0 && <div className="my-1 border-t border-line" />}
              <MenuItem icon={<FolderX size={14} />} onClick={() => (close(), move(undefined))}>
                Nessun progetto
              </MenuItem>
            </>
          )}
        </Menu>
        <Menu
          trigger={(open) => (
            <Button size="sm" onClick={open}>
              <Download size={14} /> Esporta
            </Button>
          )}
        >
          {(close) => (
            <>
              <MenuItem icon={<Download size={14} />} hint=".csv" onClick={() => (close(), onExport("csv"))}>
                Selezionati in CSV (Excel)
              </MenuItem>
              <MenuItem icon={<Braces size={14} />} hint=".json" onClick={() => (close(), onExport("json"))}>
                Selezionati in JSON
              </MenuItem>
            </>
          )}
        </Menu>
        <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-500/10 dark:text-red-400" onClick={() => void remove()}>
          <Trash2 size={14} /> Elimina
        </Button>
        <button type="button" onClick={onClear} title="Togli la selezione (Esc)" aria-label="Togli la selezione" className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-xl text-muted hover:bg-hover hover:text-text">
          <X size={15} />
        </button>
      </div>
      {editing && <BulkEditor devices={selected} onClose={() => setEditing(false)} />}
    </>
  );
}

type FieldKey = "kind" | "status" | "vendor" | "model" | "firmware" | "location" | "role" | "haCluster" | "vlans" | "supportUntil" | "url" | "notes";
const FIELDS: { key: FieldKey; label: string; hint?: string; mono?: boolean }[] = [
  { key: "kind", label: "Categoria" },
  { key: "status", label: "Stato" },
  { key: "vendor", label: "Vendor" },
  { key: "model", label: "Modello" },
  { key: "firmware", label: "Firmware / versione", mono: true },
  { key: "location", label: "Sede / edificio / rack" },
  { key: "role", label: "Ruolo" },
  { key: "haCluster", label: "Cluster HA", hint: "Gli apparati dello stesso cluster possono condividere IP", mono: true },
  { key: "vlans", label: "VLAN", mono: true },
  { key: "supportUntil", label: "Fine supporto / garanzia" },
  { key: "url", label: "Interfaccia web", mono: true },
  { key: "notes", label: "Note" },
];

/** Stesso valore di un campo su tutti i dispositivi selezionati. */
function BulkEditor({ devices, onClose }: { devices: Device[]; onClose: () => void }) {
  const kinds = useDeviceKinds();
  const all = useHub((s) => s.devices);
  const [field, setField] = useState<FieldKey>("status");
  const [value, setValue] = useState<string>(DEVICE_STATUS[0].id);
  const [notesMode, setNotesMode] = useState<"append" | "replace">("append");
  const def = FIELDS.find((f) => f.key === field)!;
  const current = (d: Device) => String(d[field] ?? "");
  const pick = (f: FieldKey) => {
    setField(f);
    // parte dal valore comune, se tutti ne hanno uno uguale
    const vals = [...new Set(devices.map((d) => String(d[f] ?? "")))];
    setValue(f === "notes" ? "" : vals.length === 1 ? vals[0] : f === "kind" ? kinds[0].id : f === "status" ? DEVICE_STATUS[0].id : "");
  };
  const next = (d: Device) => (field === "notes" && notesMode === "append" ? (value.trim() ? [d.notes.trim(), value.trim()].filter(Boolean).join("\n") : d.notes) : field === "supportUntil" ? value || undefined : value);
  const changes = devices.filter((d) => (next(d) ?? "") !== current(d)).length;
  const suggestions = useMemo(() => [...new Set(list(all).map((d) => String(d[field] ?? "")).filter(Boolean))].sort().slice(0, 50), [all, field]);
  const empties = !value.trim() && field !== "kind" && field !== "status" && !(field === "notes" && notesMode === "append");
  const show = (v: string) => (field === "kind" ? kindLabel(v) : field === "status" ? DEVICE_STATUS.find((s) => s.id === v)?.label ?? v : v);
  const distinct = [...new Set(devices.map(current))];

  const save = async () => {
    const f = field;
    const done = await applyBulk(devices, (d) => ({ [f]: next(d) }) as Patch, (k) => `«${def.label}» aggiornato su ${k === 1 ? "1 dispositivo" : `${k} dispositivi`}`);
    if (done >= 0) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Modifica ${devices.length} dispositiv${devices.length === 1 ? "o" : "i"}`}
      width={560}
      footer={
        <>
          <span className="mr-auto text-[12px] text-muted" aria-live="polite">
            {changes === 0 ? "Nessun dispositivo cambia" : `Cambia su ${changes} di ${devices.length}`}
          </span>
          <Button onClick={onClose}>Annulla</Button>
          <Button variant="primary" disabled={changes === 0} onClick={() => void save()}>
            Applica a {changes || devices.length}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="Campo da modificare">
          <Select value={field} onChange={(e) => pick(e.target.value as FieldKey)}>
            {FIELDS.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="rounded-lg bg-panel-2 px-3 py-2 text-[12px] text-muted">
          Ora:{" "}
          {distinct.length === 1 ? (
            <b className="font-semibold text-text">{distinct[0] ? show(distinct[0]) : "vuoto"}</b>
          ) : (
            <>
              {distinct.length} valori diversi ({distinct.slice(0, 4).map((v) => (v ? show(v) : "vuoto")).join(", ")}
              {distinct.length > 4 ? "…" : ""})
            </>
          )}
        </div>
        <Field label={field === "notes" ? "Testo" : "Nuovo valore"} hint={def.hint}>
          {field === "kind" ? (
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Categoria">
              {kinds.map((k) => (
                <button key={k.id} type="button" role="radio" aria-checked={value === k.id} onClick={() => setValue(k.id)} className={clsx("flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px]", value === k.id ? "border-accent bg-accent-soft text-accent" : "border-line bg-panel text-muted hover:text-text")}>
                  <KindIcon kind={k.id} size={13} /> {k.label}
                </button>
              ))}
            </div>
          ) : field === "status" ? (
            <Select value={value} onChange={(e) => setValue(e.target.value)}>
              {DEVICE_STATUS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          ) : field === "supportUntil" ? (
            <Input type="date" value={value} onChange={(e) => setValue(e.target.value)} />
          ) : field === "notes" ? (
            <Textarea rows={3} value={value} onChange={(e) => setValue(e.target.value)} placeholder={notesMode === "append" ? "Riga da aggiungere in fondo alle note di ciascuno" : "Nuove note (sostituiscono quelle attuali)"} />
          ) : (
            <>
              <Input list="ph-bulk-values" value={value} onChange={(e) => setValue(e.target.value)} className={clsx(def.mono && "font-mono")} placeholder="Lascia vuoto per svuotare il campo" autoFocus />
              <datalist id="ph-bulk-values">
                {suggestions.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        {field === "notes" && (
          <div className="flex gap-1.5" role="radiogroup" aria-label="Come modificare le note">
            {(
              [
                ["append", "Aggiungi in fondo"],
                ["replace", "Sostituisci"],
              ] as const
            ).map(([m, l]) => (
              <button key={m} type="button" role="radio" aria-checked={notesMode === m} onClick={() => setNotesMode(m)} className={clsx("h-8 rounded-lg border px-3 text-[12.5px]", notesMode === m ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:text-text")}>
                {l}
              </button>
            ))}
          </div>
        )}
        {empties && changes > 0 && <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-[12px] text-amber-700 dark:text-amber-300">Il campo verrà svuotato su {changes} dispositivi.</div>}
      </div>
    </Modal>
  );
}

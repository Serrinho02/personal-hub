/** Import / export massivo dell'inventario (dispositivi + sottoreti) in CSV e JSON. */
import { devicesFromCsv, devicesToCsv, normalizeDevice, type Device } from "../core/devices";
import { normalizeSubnet, parseNet, type IpSubnet } from "../core/ipam";
import { projectPath } from "../core/projectTree";
import type { Project } from "../core/types";
import { useHub, list } from "../store/hub";
import { asHubError, backend } from "./backend";

export const JSON_FORMAT = "personalhub-inventory";

const b64 = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

const stripMeta = <T extends { rev?: number }>(x: T) => {
  const { rev: _r, ...rest } = x;
  void _r;
  return rest;
};

export function inventoryJson(devices: Device[], subnets: IpSubnet[], projects: Record<string, Project>, withPasswords: boolean): string {
  const pname = (id?: string) => (id && projects[id] ? projectPath(projects[id], projects) : undefined);
  return JSON.stringify(
    {
      format: JSON_FORMAT,
      version: 1,
      exportedAt: new Date().toISOString(),
      passwords: withPasswords,
      devices: devices.map((d) => ({
        ...stripMeta(d),
        project: pname(d.projectId),
        credentials: d.credentials.map((c) => (withPasswords ? c : { ...c, password: "" })),
      })),
      subnets: subnets.map((s) => ({ ...stripMeta(s), project: pname(s.projectId) })),
    },
    null,
    2,
  );
}

export async function exportInventory(kind: "csv" | "json", devices: Device[], subnets: IpSubnet[], name: string, withPasswords: boolean): Promise<boolean> {
  const projects = useHub.getState().projects;
  const pname = (id?: string) => (id && projects[id] ? projectPath(projects[id], projects) : "");
  const text = kind === "csv" ? devicesToCsv(devices, pname, withPasswords) : inventoryJson(devices, subnets, projects, withPasswords);
  return backend().exportBinary(`${name}.${kind}`, b64(text), kind, kind === "csv" ? "CSV (Excel)" : "JSON");
}

export interface ImportResult {
  added: number;
  updated: number;
  subnetsAdded: number;
  subnetsUpdated: number;
  skippedPasswords: boolean;
}

/**
 * Importa CSV o JSON. Un dispositivo già presente (stesso id, seriale o hostname) viene aggiornato,
 * non duplicato; le sottoreti si riconoscono da rete + progetto.
 */
export async function importInventory(text: string, fileName: string, opts: { projectId?: string; allowPasswords: boolean }): Promise<ImportResult> {
  const st = useHub.getState();
  const projects = list(st.projects);
  const byName = (name?: string) => {
    if (!name) return undefined;
    const n = name.trim().toLowerCase();
    return projects.find((p) => p.name.toLowerCase() === n || projectPath(p, st.projects).toLowerCase() === n)?.id;
  };
  let items: Partial<Device>[] = [];
  let subnets: Partial<IpSubnet>[] = [];
  const isJson = /\.json$/i.test(fileName) || /^\s*[[{]/.test(text);
  if (isJson) {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error("Il file JSON non è valido");
    }
    const obj = (Array.isArray(data) ? { devices: data } : data) as { devices?: unknown[]; subnets?: unknown[] };
    if (!Array.isArray(obj.devices) && !Array.isArray(obj.subnets)) throw new Error("Nel JSON non ci sono «devices» né «subnets»");
    items = (obj.devices ?? []).filter((x): x is Record<string, unknown> => !!x && typeof x === "object").map((raw) => {
      const d = normalizeDevice({ ...raw, id: typeof raw.id === "string" ? raw.id : "" });
      const projectId = (typeof raw.projectId === "string" && st.projects[raw.projectId] ? raw.projectId : undefined) ?? byName(raw.project as string | undefined);
      return { ...d, projectId, id: d.id || undefined } as Partial<Device>;
    });
    subnets = (obj.subnets ?? []).filter((x): x is Record<string, unknown> => !!x && typeof x === "object").map((raw) => {
      const s = normalizeSubnet(raw);
      const projectId = (typeof raw.projectId === "string" && st.projects[raw.projectId] ? raw.projectId : undefined) ?? byName(raw.project as string | undefined);
      return { ...s, projectId, id: s.id || undefined };
    });
  } else {
    items = devicesFromCsv(text, (n) => byName(n));
    if (!items.length) throw new Error("Nessun dispositivo trovato: serve almeno una colonna «Hostname» o «IP gestione» nella prima riga");
  }

  const res: ImportResult = { added: 0, updated: 0, subnetsAdded: 0, subnetsUpdated: 0, skippedPasswords: false };
  for (const it of items) {
    const all = list(useHub.getState().devices);
    const same =
      (it.id && useHub.getState().devices[it.id]) ||
      all.find((d) => (it.serial && d.serial && d.serial.toLowerCase() === it.serial.toLowerCase()) || (it.name && d.name && d.name.toLowerCase() === it.name.toLowerCase()));
    const patch = Object.fromEntries(Object.entries(it).filter(([k, v]) => k !== "id" && k !== "rev" && k !== "createdAt" && k !== "updatedAt" && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0))) as Partial<Device>;
    if (patch.credentials) {
      if (!opts.allowPasswords) {
        res.skippedPasswords ||= patch.credentials.some((c) => c.password);
        patch.credentials = patch.credentials.map((c) => ({ ...c, password: "" }));
      }
      // password vuote nell'export: non cancellano quelle già salvate
      if (same) patch.credentials = patch.credentials.map((c) => ({ ...c, password: c.password || same.credentials.find((o) => o.id === c.id || (o.kind === c.kind && o.username === c.username))?.password || "" }));
    }
    if (!patch.projectId && opts.projectId) patch.projectId = opts.projectId;
    if (same) {
      await useHub.getState().updateDevice(same.id, patch);
      res.updated++;
    } else if (await useHub.getState().addDevice({ ...patch, ...(it.id && isJson ? { id: it.id } : {}) })) res.added++;
  }
  for (const sn of subnets) {
    const net = parseNet(sn.cidr ?? "");
    if (!net) continue;
    const projectId = sn.projectId ?? opts.projectId;
    const same = (sn.id && useHub.getState().subnets[sn.id]) || list(useHub.getState().subnets).find((x) => (parseNet(x.cidr)?.network ?? -1) === net.network && parseNet(x.cidr)?.prefix === net.prefix && x.projectId === projectId);
    const patch = { ...sn, projectId };
    delete patch.id;
    delete patch.rev;
    if (same) {
      await useHub.getState().updateSubnet(same.id, patch);
      res.subnetsUpdated++;
    } else if (await useHub.getState().addSubnet({ ...patch, ...(sn.id ? { id: sn.id } : {}) })) res.subnetsAdded++;
  }
  return res;
}

export function importSummary(r: ImportResult): string {
  const parts = [r.added && `${r.added} dispositivi aggiunti`, r.updated && `${r.updated} aggiornati`, r.subnetsAdded && `${r.subnetsAdded} sottoreti aggiunte`, r.subnetsUpdated && `${r.subnetsUpdated} sottoreti aggiornate`].filter(Boolean);
  return (parts.join(", ") || "Nessuna modifica") + (r.skippedPasswords ? " · password ignorate: attiva la cifratura per importarle" : "");
}

export const ioError = (e: unknown) => (e instanceof Error ? e.message : asHubError(e).message);

import clsx from "clsx";
import { ArrowDown, ArrowUp, Copy, CopyPlus, Download, EthernetPort, ExternalLink, MoreHorizontal, Plus, Radio, Search, Trash2, TriangleAlert, Upload , CheckSquare, FileText, Link2, Workflow , SquareTerminal , Braces } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { todayISO } from "../core/dates";
import { addressText, blankDevice, CSV_COLUMNS, DEVICE_STATUS, kindDef, deviceWarnings, haCandidates, ipClashes, ipKey, ipOnly, isIPv4, suggestClusterName, type Device, type DeviceKind } from "../core/devices";
import { projectOptions, withDescendants } from "../core/projectTree";
import { norm } from "../core/search";
import { asHubError, backend } from "../lib/backend";
import { list, useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { KindIcon, useDeviceKinds } from "./DeviceIcons";
import { BulkBar } from "./DeviceBulk";
import { CredentialsEditor, InterfacesEditor, useCredentialsAllowed } from "./DeviceDetails";
import { connectSsh } from "../lib/ssh";
import { exportInventory, importInventory, importSummary, ioError } from "../lib/inventoryIO";
import { deviceRefsOf } from "../core/links";
import { Button, Field, IconButton, Input, Menu, MenuItem, Modal, Select, Textarea } from "./ui";

const COMMON_VENDORS = ["Fortinet", "Cisco", "HPE Aruba", "Juniper", "Palo Alto Networks", "Check Point", "Ubiquiti", "MikroTik", "Huawei", "Extreme Networks", "Dell", "HPE", "VMware", "EfficientIP"];

type SortKey = "name" | "mgmtIp" | "model" | "location" | "firmware" | "status";

/** Inventario dispositivi: tutto, oppure di un progetto (con i sottoprogetti). */
export function DeviceInventory({ projectId, openId }: { projectId?: string; openId?: string }) {
  const devicesMap = useHub((s) => s.devices);
  const projects = useHub((s) => s.projects);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<DeviceKind | "">("");
  const [showRetired, setShowRetired] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  const [editing, setEditing] = useState<Device | null>(null);
  // selezione multipla: clic sulla casella, Maiusc+clic per un intervallo, Ctrl+clic sulla riga
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const anchor = useRef<string | null>(null);
  const kinds = useDeviceKinds();
  const today = todayISO();
  useEffect(() => {
    if (openId && devicesMap[openId]) setEditing(devicesMap[openId]);
  }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => list(devicesMap), [devicesMap]);
  const scope = useMemo(() => (projectId ? withDescendants(projectId, projects) : null), [projectId, projects]);
  const inScope = useMemo(() => all.filter((d) => !scope || (d.projectId && scope.includes(d.projectId))), [all, scope]);
  const rows = useMemo(() => {
    const terms = norm(q).split(/\s+/).filter(Boolean);
    const key = (d: Device) => (sort.key === "mgmtIp" ? ipKey(d.mgmtIp) : sort.key === "model" ? `${d.vendor} ${d.model}` : sort.key === "status" ? String(DEVICE_STATUS.findIndex((s) => s.id === d.status)) : (d[sort.key] ?? "")).toLowerCase();
    return inScope
      .filter((d) => (showRetired || d.status !== "retired") && (!kind || d.kind === kind))
      .filter((d) => terms.every((t) => norm(`${d.name} ${addressText(d)} ${d.serial} ${d.vendor} ${d.model} ${d.firmware} ${d.vlans} ${d.location} ${d.role} ${d.notes}`).includes(t)))
      .sort((a, b) => key(a).localeCompare(key(b), "it", { numeric: true }) * sort.dir || a.name.localeCompare(b.name, "it", { numeric: true }));
  }, [inScope, q, kind, showRetired, sort]);
  const counts = useMemo(() => {
    const m = new Map<DeviceKind, number>();
    for (const d of inScope) if (showRetired || d.status !== "retired") m.set(d.kind, (m.get(d.kind) ?? 0) + 1);
    return m;
  }, [inScope, showRetired]);
  const retired = inScope.filter((d) => d.status === "retired").length;
  // la selezione tiene solo dispositivi che esistono ancora
  useEffect(() => {
    setSel((s) => {
      const keep = [...s].filter((id) => devicesMap[id]);
      return keep.length === s.size ? s : new Set(keep);
    });
  }, [devicesMap]);
  const selected = useMemo(() => [...sel].map((id) => devicesMap[id]).filter(Boolean), [sel, devicesMap]);
  const visibleSel = rows.filter((d) => sel.has(d.id)).length;
  const allOn = rows.length > 0 && visibleSel === rows.length;
  const toggleOne = (id: string, e?: { shiftKey: boolean }) => {
    setSel((s) => {
      const n = new Set(s);
      const on = !s.has(id);
      if (e?.shiftKey && anchor.current && anchor.current !== id) {
        const a = rows.findIndex((d) => d.id === anchor.current);
        const b = rows.findIndex((d) => d.id === id);
        if (a >= 0 && b >= 0) {
          for (const d of rows.slice(Math.min(a, b), Math.max(a, b) + 1)) on ? n.add(d.id) : n.delete(d.id);
          return n;
        }
      }
      on ? n.add(id) : n.delete(id);
      return n;
    });
    anchor.current = id;
  };
  const toggleAll = () =>
    setSel((s) => {
      const n = new Set(s);
      if (allOn) rows.forEach((d) => n.delete(d.id));
      else rows.forEach((d) => n.add(d.id));
      return n;
    });
  const clearSel = () => setSel(new Set());
  useEffect(() => {
    if (!sel.size) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("[aria-modal=true]")) return;
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,select")) return;
      setSel(new Set());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel.size]);
  const warnCount = inScope.filter((d) => deviceWarnings(d, all, today).length).length;
  // coppie che condividono IP ed hanno stesso modello: probabilmente in alta affidabilità
  const haGroups = useMemo(() => haCandidates(all).filter((g) => g.some((d) => inScope.includes(d))), [all, inScope]);
  const groupInHa = async (groups: Device[][]) => {
    const st = useHub.getState();
    for (const g of groups) {
      const name = suggestClusterName(g);
      for (const d of g) if (d.haCluster !== name) await st.updateDevice(d.id, { haCluster: name });
    }
    toast("success", groups.length === 1 ? `Cluster HA «${suggestClusterName(groups[0])}» creato` : `${groups.length} cluster HA creati`);
  };

  const confirm = useUi((s) => s.confirm);
  const credsAllowed = useCredentialsAllowed();
  const subnetsMap = useHub((s) => s.subnets);
  const exportAs = async (kind: "csv" | "json", only?: Device[]) => {
    const items = only ?? rows;
    const hasPw = items.some((d) => d.credentials.some((c) => c.password));
    const withPasswords =
      hasPw &&
      (await confirm({
        title: "Includere le password?",
        message: "Il file conterrà le password in chiaro: conservalo in un posto sicuro e cancellalo quando non serve più. Senza password vengono esportati comunque utenti e porte.",
        confirmLabel: "Includi le password",
        cancelLabel: "Esporta senza password",
      }));
    // con una selezione, il JSON porta solo le sottoreti dei loro progetti
    const projs = only ? new Set(only.map((d) => d.projectId).filter(Boolean)) : null;
    const scopeSubnets = list(subnetsMap).filter((x) => (projs ? !!x.projectId && projs.has(x.projectId) : !scope || (x.projectId && scope.includes(x.projectId))));
    try {
      const name = `inventario${projectId && projects[projectId] ? "-" + projects[projectId].name.replace(/[^\w-]+/g, "_") : ""}${only ? "-selezione" : ""}-${today}`;
      if (await exportInventory(kind, items, scopeSubnets, name, withPasswords)) toast("success", kind === "csv" ? `${items.length} dispositivi esportati` : `${items.length} dispositivi e ${scopeSubnets.length} sottoreti esportati`);
    } catch (e) {
      toast("error", ioError(e));
    }
  };
  const importFile = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,.json,text/csv,application/json,.txt";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try {
        toast("success", importSummary(await importInventory(await f.text(), f.name, { projectId, allowPasswords: credsAllowed })));
      } catch (e) {
        toast("error", ioError(e));
      }
    };
    input.click();
  };

  const Th = ({ k, children, className }: { k: SortKey; children: ReactNode; className?: string }) => (
    <th className={clsx("px-3 py-2 text-left", className)}>
      <button type="button" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? ((-s.dir) as 1 | -1) : 1 }))} className={clsx("flex items-center gap-1 uppercase tracking-[0.05em] hover:text-text", sort.key === k && "text-text")}>
        {children}
        {sort.key === k && (sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
      </button>
    </th>
  );

  return (
    <div className="flex flex-col gap-3" aria-label="Inventario dispositivi">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-72">
          <Search size={13} className="absolute left-2.5 top-2.5 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca hostname, IP, seriale, VLAN…" className="pl-7" aria-label="Cerca nell'inventario" />
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Tipo di dispositivo">
          <KindPill active={!kind} onClick={() => setKind("")}>
            Tutti <span className="opacity-60 tabular">{[...counts.values()].reduce((a, b) => a + b, 0)}</span>
          </KindPill>
          {[...kinds.map((k) => k.id), ...[...counts.keys()].filter((id) => !kinds.some((k) => k.id === id))]
            .filter((id) => counts.get(id))
            .map((id) => (
              <KindPill key={id} active={kind === id} onClick={() => setKind(kind === id ? "" : id)}>
                <KindIcon kind={id} size={12} /> {kindDef(id).label} <span className="opacity-60 tabular">{counts.get(id)}</span>
              </KindPill>
            ))}
        </div>
        <span className="flex-1" />
        {warnCount > 0 && (
          <span className="flex items-center gap-1 text-[12px] text-amber-600" title="Dispositivi con IP duplicati o non validi, hostname/seriali duplicati o supporto scaduto">
            <TriangleAlert size={13} /> {warnCount} da controllare
          </span>
        )}
        {haGroups.length > 0 && (
          <div role="status" aria-label="Possibili coppie HA" className="order-last flex w-full flex-wrap items-center gap-2 rounded-xl border border-accent/25 bg-accent-soft/60 px-3 py-2 text-[12.5px]">
            <span className="flex h-6 items-center rounded-md bg-accent px-1.5 text-[10.5px] font-bold tracking-wide text-white">HA</span>
            <span className="min-w-0 flex-1">
              {haGroups.length === 1 ? (
                <>
                  <b>{haGroups[0].map((d) => d.name || d.mgmtIp).join(" + ")}</b> condividono degli IP e sono lo stesso modello: sono un cluster in alta affidabilità?
                </>
              ) : (
                <>
                  <b>{haGroups.length} coppie</b> di apparati uguali condividono degli IP ({haGroups.map((g) => g.map((d) => d.name || d.mgmtIp).join(" + ")).join(" · ")}): sono cluster in alta affidabilità?
                </>
              )}{" "}
              <span className="text-muted">Gli IP condivisi nello stesso cluster non vengono più segnalati.</span>
            </span>
            <Button size="sm" variant="primary" onClick={() => void groupInHa(haGroups)}>
              {haGroups.length === 1 ? "Sì, raggruppa in HA" : "Sì, raggruppa tutte"}
            </Button>
          </div>
        )}
        <Menu
          align="right"
          trigger={(open) => (
            <IconButton title="Importa / esporta" onClick={open} className="h-9 w-9 border border-line">
              <MoreHorizontal size={16} />
            </IconButton>
          )}
        >
          {(close) => (
            <>
              <MenuItem icon={<Upload size={14} />} onClick={() => (close(), importFile())} hint=".csv .json">
                Importa da CSV o JSON
              </MenuItem>
              <MenuItem icon={<Download size={14} />} onClick={() => (close(), void exportAs("csv"))} hint=".csv">
                Esporta in CSV (Excel)
              </MenuItem>
              <MenuItem icon={<Braces size={14} />} onClick={() => (close(), void exportAs("json"))} hint=".json">
                Esporta in JSON (completo)
              </MenuItem>
              {retired > 0 && (
                <MenuItem icon={<Radio size={14} />} onClick={() => (close(), setShowRetired(!showRetired))}>
                  {showRetired ? "Nascondi i dismessi" : `Mostra i dismessi (${retired})`}
                </MenuItem>
              )}
            </>
          )}
        </Menu>
        <Button variant="primary" onClick={() => setEditing(blankDevice({ projectId, kind: kind || "switch" }))}>
          <Plus size={15} /> Nuovo dispositivo
        </Button>
      </div>

      {inScope.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center">
          <div className="grad flex h-12 w-12 items-center justify-center rounded-2xl text-white">
            <EthernetPort size={22} />
          </div>
          <div className="mt-1 text-[15px] font-semibold">Nessun dispositivo{projectId ? " in questo progetto" : ""}</div>
          <div className="max-w-md text-[13px] text-muted">
            Tieni qui firewall, switch, access point e server con IP di gestione, seriali, firmware e sede. Puoi anche importarli da un file CSV esportato da Excel (colonne come {CSV_COLUMNS.slice(0, 4).map((c) => c.label).join(", ")}…).
          </div>
          <div className="mt-2 flex gap-2">
            <Button variant="primary" onClick={() => setEditing(blankDevice({ projectId, kind: "switch" }))}>
              <Plus size={15} /> Aggiungi il primo
            </Button>
            <Button onClick={importFile}>
              <Upload size={14} /> Importa CSV o JSON
            </Button>
          </div>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-[13px]">
            <thead className="border-b border-line text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">
              <tr>
                <th className="w-9 py-2 pl-3 pr-0">
                  <Check checked={allOn} mixed={!allOn && visibleSel > 0} onChange={toggleAll} label={allOn ? "Deseleziona tutti" : "Seleziona tutti quelli in elenco"} />
                </th>
                <Th k="name">Hostname</Th>
                <Th k="mgmtIp">IP gestione</Th>
                <Th k="model">Modello</Th>
                <th className="px-3 py-2 text-left">Seriale</th>
                <Th k="firmware">Firmware</Th>
                <th className="px-3 py-2 text-left">VLAN</th>
                <Th k="location">Sede / rack</Th>
                {!projectId && <th className="px-3 py-2 text-left">Progetto</th>}
                <Th k="status" className="w-10">
                  <span className="sr-only">Stato</span>●
                </Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const warn = deviceWarnings(d, all, today);
                const st = DEVICE_STATUS.find((s) => s.id === d.status)!;
                return (
                  <tr
                    key={d.id}
                    data-device={d.id}
                    tabIndex={0}
                    aria-selected={sel.has(d.id)}
                    onClick={(e: MouseEvent) => {
                      // con Ctrl/Maiusc, o se c'è già una selezione, il clic seleziona invece di aprire
                      if (e.ctrlKey || e.metaKey || e.shiftKey) return toggleOne(d.id, e);
                      setEditing(d);
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "Enter") setEditing(d);
                      else if (e.key === " ") (e.preventDefault(), toggleOne(d.id, e));
                      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") (e.preventDefault(), toggleAll());
                    }}
                    className={clsx("group cursor-pointer select-none border-b border-line/70 last:border-0 focus-visible:outline-none", sel.has(d.id) ? "bg-accent-soft/60 hover:bg-accent-soft" : "hover:bg-panel-2 focus-visible:bg-accent-soft", d.status === "retired" && "opacity-55")}
                  >
                    <td className="w-9 py-2 pl-3 pr-0" onClick={(e) => (e.stopPropagation(), toggleOne(d.id, e))}>
                      <Check checked={sel.has(d.id)} onChange={() => undefined} label={`Seleziona ${d.name || d.mgmtIp || "dispositivo"}`} tabIndex={-1} stop={false} />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent" title={kindDef(d.kind).label}>
                          <KindIcon kind={d.kind} size={14} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-semibold">{d.name || <span className="text-faint">senza nome</span>}</span>
                            {d.haCluster && (
                              <span title={`Cluster HA «${d.haCluster}»: con ${all.filter((o) => o.id !== d.id && o.haCluster === d.haCluster && (o.projectId ?? "") === (d.projectId ?? "")).map((o) => o.name).join(", ") || "nessun altro apparato"}`} className="shrink-0 rounded bg-accent-soft px-1 text-[10px] font-bold tracking-wide text-accent">
                                HA
                              </span>
                            )}
                          </div>
                          {d.role && <div className="truncate text-[11.5px] text-muted">{d.role}</div>}
                        </div>
                        {warn.length > 0 && (
                          <span title={warn.join("\n")} className="text-amber-500" aria-label={warn.join(", ")}>
                            <TriangleAlert size={13} />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      {d.mgmtIp ? (
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-[12.5px]">{d.mgmtIp}</span>
                          {d.interfaces.length > 0 && (
                            <span title={d.interfaces.map((i) => `${i.name || "?"} ${i.ip}${i.vlan ? " vlan " + i.vlan : ""}${i.peer ? " → " + i.peer : ""}`).join("\n")} className="rounded-full bg-panel-2 px-1.5 text-[10.5px] font-semibold text-muted">
                              +{d.interfaces.length}
                            </span>
                          )}
                          <RowBtn title="Apri SSH" onClick={() => void connectSsh(d)}>
                            <SquareTerminal size={12} />
                          </RowBtn>
                          <RowBtn title="Copia l'IP" onClick={() => void navigator.clipboard.writeText(ipOnly(d.mgmtIp)).then(() => toast("success", "IP copiato"))}>
                            <Copy size={12} />
                          </RowBtn>
                          <RowBtn title="Apri l'interfaccia web" onClick={() => openWeb(d)}>
                            <ExternalLink size={12} />
                          </RowBtn>
                        </div>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="truncate">{d.model || "—"}</div>
                      {d.vendor && <div className="truncate text-[11.5px] text-muted">{d.vendor}</div>}
                    </td>
                    <td className="px-3 py-2 font-mono text-[12px] text-muted">{d.serial || "—"}</td>
                    <td className="px-3 py-2 font-mono text-[12px]">{d.firmware || "—"}</td>
                    <td className="max-w-[140px] truncate px-3 py-2 font-mono text-[12px] text-muted" title={d.vlans}>
                      {d.vlans || "—"}
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2 text-muted" title={d.location}>
                      {d.location || "—"}
                    </td>
                    {!projectId && (
                      <td className="max-w-[180px] truncate px-3 py-2 text-[12px] text-muted">
                        {d.projectId && projects[d.projectId] ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full" style={{ background: projects[d.projectId].color }} />
                            {projects[d.projectId].name}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2">
                      <span className="block h-2.5 w-2.5 rounded-full" style={{ background: st.color }} title={st.label} aria-label={st.label} />
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-3 py-8 text-center text-muted">
                    Nessun dispositivo corrisponde alla ricerca.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {selected.length > 0 && <BulkBar selected={selected} hidden={selected.length - visibleSel} onClear={clearSel} onExport={(k) => void exportAs(k, selected)} />}
      {editing && <DeviceEditor key={editing.id} device={editing} onClose={() => setEditing(null)} onDuplicate={(d) => setEditing(d)} />}
    </div>
  );
}

function openWeb(d: Device) {
  const url = d.url.trim() || (d.mgmtIp ? `https://${ipOnly(d.mgmtIp)}` : "");
  if (url) backend().openUrl(url).catch((e) => toast("error", asHubError(e).message));
}

/** Casella di selezione (anche «parziale» per l'intestazione). */
function Check({ checked, mixed, onChange, label, tabIndex, stop = true }: { checked: boolean; mixed?: boolean; onChange: () => void; label: string; tabIndex?: number; stop?: boolean }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      title={label}
      tabIndex={tabIndex}
      checked={checked}
      ref={(el) => {
        if (el) el.indeterminate = !!mixed;
      }}
      onChange={onChange}
      onClick={(e) => stop && e.stopPropagation()}
      className="h-4 w-4 cursor-pointer accent-[var(--accent)] align-middle"
    />
  );
}

function RowBtn({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={(e) => (e.stopPropagation(), onClick())}
      className="flex h-5 w-5 items-center justify-center rounded text-faint opacity-0 hover:bg-panel hover:text-text group-hover:opacity-100 focus:opacity-100"
    >
      {children}
    </button>
  );
}

function KindPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={clsx("flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors", active ? "border-accent/40 bg-accent-soft text-accent" : "border-line bg-panel text-muted hover:text-text")}
    >
      {children}
    </button>
  );
}

function DeviceEditor({ device, onClose, onDuplicate }: { device: Device; onClose: () => void; onDuplicate: (d: Device) => void }) {
  const kinds = useDeviceKinds();
  const projects = useHub((s) => s.projects);
  const devices = useHub((s) => s.devices);
  const confirm = useUi((s) => s.confirm);
  const isNew = !devices[device.id];
  const [d, setD] = useState<Device>(device);
  const [tab, setTab] = useState<"general" | "ifaces" | "creds" | "refs">("general");
  const credsAllowed = useCredentialsAllowed();
  const set = (patch: Partial<Device>) => setD((x) => ({ ...x, ...patch }));
  // apparati da mettere nello stesso cluster al salvataggio (già considerati negli avvisi)
  const [haPeers, setHaPeers] = useState<string[]>([]);
  const others = list(devices).map((o) => (haPeers.includes(o.id) && d.haCluster.trim() ? { ...o, haCluster: d.haCluster, projectId: o.projectId ?? d.projectId } : o));
  const warnings = deviceWarnings(d, others, todayISO());
  const vendors = useMemo(() => [...new Set([...list(devices).map((x) => x.vendor).filter(Boolean), ...COMMON_VENDORS])], [devices]);
  const ipBad = d.mgmtIp.trim() !== "" && warnings.includes("IP di gestione non valido");
  const clashes = ipClashes(d, others);
  const clusters = useMemo(() => [...new Set(list(devices).map((x) => x.haCluster).filter(Boolean))].sort(), [devices]);
  const clusterMates = list(devices).filter((o) => o.id !== d.id && d.haCluster.trim() && o.haCluster.trim().toLowerCase() === d.haCluster.trim().toLowerCase() && (o.projectId ?? "") === (d.projectId ?? ""));

  const save = async () => {
    if (!d.name.trim() && !d.mgmtIp.trim()) return toast("error", "Indica almeno l'hostname o l'IP di gestione");
    // senza cifratura le password non vengono salvate (le credenziali già presenti restano com'erano)
    const toSave: Device = credsAllowed ? d : { ...d, credentials: device.credentials };
    const clean = { ...toSave, interfaces: toSave.interfaces.filter((i) => i.ip.trim() || i.name.trim()), credentials: toSave.credentials.filter((c) => c.username || c.password || c.label) };
    const st = useHub.getState();
    if (isNew) await st.addDevice({ ...clean, rev: 0 });
    else await st.updateDevice(d.id, clean);
    if (clean.haCluster) for (const id of haPeers) if (st.devices[id] && st.devices[id].haCluster !== clean.haCluster) await st.updateDevice(id, { haCluster: clean.haCluster, projectId: st.devices[id].projectId ?? clean.projectId });
    onClose();
  };
  const TabBtn = ({ id, label, count }: { id: typeof tab; label: string; count?: number }) => (
    <button type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={clsx("flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium", tab === id ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-text")}>
      {label}
      {count !== undefined && count > 0 && <span className="rounded-full bg-panel px-1.5 text-[10.5px] tabular text-muted">{count}</span>}
    </button>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? "Nuovo dispositivo" : d.name || "Dispositivo"}
      width={860}
      footer={
        <>
          {!isNew && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={async () => {
                if (!(await confirm({ title: "Eliminare il dispositivo?", message: `«${d.name || d.mgmtIp}» finirà nel cestino.`, confirmLabel: "Elimina", danger: true }))) return;
                await useHub.getState().remove("devices", d.id, "Dispositivo");
                onClose();
              }}
            >
              <Trash2 size={14} /> Elimina
            </Button>
          )}
          {!isNew && (
            <Button onClick={() => onDuplicate(blankDevice({ ...withoutMeta(d), name: d.name.replace(/(\d+)$/, (m) => String(Number(m) + 1).padStart(m.length, "0")), serial: "", mgmtIp: nextIp(d.mgmtIp) }))} title="Nuovo dispositivo con gli stessi dati (hostname e IP successivi)">
              <CopyPlus size={14} /> Duplica
            </Button>
          )}
          {(ipOnly(d.mgmtIp) || d.name) && (
            <Button onClick={() => void connectSsh(d)} title="Apre una sessione SSH in Windows Terminal; la password viene copiata negli appunti">
              <SquareTerminal size={14} /> SSH
            </Button>
          )}
          <Button onClick={onClose}>Annulla</Button>
          <Button variant="primary" onClick={save}>
            Salva
          </Button>
        </>
      }
    >
      <div role="tablist" aria-label="Sezioni del dispositivo" className="-mt-1 mb-3 flex gap-1 border-b border-line pb-2">
        <TabBtn id="general" label="Generale" />
        <TabBtn id="ifaces" label="Interfacce e IP" count={d.interfaces.length} />
        <TabBtn id="creds" label="Credenziali" count={d.credentials.length} />
        {!isNew && <TabBtn id="refs" label="Dove compare" />}
      </div>
      {tab === "ifaces" && <InterfacesEditor value={d.interfaces} onChange={(interfaces) => set({ interfaces })} selfName={d.name} />}
      {tab === "creds" && <CredentialsEditor device={d} value={d.credentials} onChange={(credentials) => set({ credentials })} />}
      {tab === "refs" && !isNew && <div className="grid grid-cols-2"><DeviceReferences device={d} onNavigate={onClose} /></div>}
      <form
        hidden={tab !== "general"}
        className="grid grid-cols-2 gap-x-4 gap-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && void save()}
      >
        <Field label="Hostname">
          <Input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="es. FW-MI-01" className="font-mono" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Tipo">
            <Select value={d.kind} onChange={(e) => set({ kind: e.target.value as DeviceKind })}>
              {kinds.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
              {!kinds.some((k) => k.id === d.kind) && <option value={d.kind}>{d.kind} (categoria eliminata)</option>}
            </Select>
          </Field>
          <Field label="Stato">
            <Select value={d.status} onChange={(e) => set({ status: e.target.value as Device["status"] })}>
              {DEVICE_STATUS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="IP di gestione" hint={ipBad ? "Formato non valido (es. 10.10.0.1 oppure 10.10.0.1/24)" : undefined}>
          <div className="flex gap-1.5">
            <Input value={d.mgmtIp} onChange={(e) => set({ mgmtIp: e.target.value })} placeholder="10.10.0.1/24" className={clsx("font-mono", ipBad && "border-danger")} aria-invalid={ipBad} />
            <IconButton title="Apri l'interfaccia web" onClick={() => openWeb(d)} className="h-9 w-9 shrink-0 border border-line">
              <ExternalLink size={14} />
            </IconButton>
          </div>
        </Field>
        <Field label="Altri indirizzi">
          <button type="button" onClick={() => setTab("ifaces")} className="flex h-9 w-full items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-left text-[12.5px] hover:border-accent/50">
            <span className="min-w-0 flex-1 truncate font-mono text-muted">{d.interfaces.length ? d.interfaces.map((i) => i.ip).filter(Boolean).join(", ") : "Nessuna interfaccia: aggiungi IP di servizio e punto-punto"}</span>
            <span className="shrink-0 font-semibold text-accent">Modifica</span>
          </button>
        </Field>
        <Field label="Vendor">
          <Input list="ph-vendors" value={d.vendor} onChange={(e) => set({ vendor: e.target.value })} placeholder="Fortinet, Cisco, HPE Aruba…" />
          <datalist id="ph-vendors">
            {vendors.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </Field>
        <Field label="Modello">
          <Input value={d.model} onChange={(e) => set({ model: e.target.value })} placeholder="es. FortiGate 3201F" />
        </Field>
        <Field label="Numero di serie">
          <Input value={d.serial} onChange={(e) => set({ serial: e.target.value })} className="font-mono" />
        </Field>
        <Field label="Firmware / versione">
          <Input value={d.firmware} onChange={(e) => set({ firmware: e.target.value })} placeholder="es. 7.4.4" className="font-mono" />
        </Field>
        <Field label="VLAN">
          <Input value={d.vlans} onChange={(e) => set({ vlans: e.target.value })} placeholder="es. 10,20,100-110" className="font-mono" />
        </Field>
        <Field label="Ruolo">
          <Input value={d.role} onChange={(e) => set({ role: e.target.value })} placeholder="es. core, accesso piano 2, FW inner" />
        </Field>
        <Field label="Cluster HA" hint={d.haCluster ? (clusterMates.length || haPeers.length ? `Insieme a ${[...clusterMates.map((o) => o.name), ...haPeers.map((id) => devices[id]?.name).filter((n) => n && !clusterMates.some((o) => o.name === n))].join(", ")}: possono condividere IP (cluster, management)` : "Dai lo stesso nome all'altro apparato della coppia") : "Apparati in alta affidabilità: stesso nome qui, così gli IP condivisi non risultano duplicati"}>
          <Input list="ph-clusters" value={d.haCluster} onChange={(e) => set({ haCluster: e.target.value })} placeholder="es. FW-MI (vuoto se non è in HA)" className="font-mono" />
          <datalist id="ph-clusters">
            {clusters.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Sede / edificio / rack">
          <Input value={d.location} onChange={(e) => set({ location: e.target.value })} placeholder="es. Milano · CED · Rack A3 U12" />
        </Field>
        <Field label="Progetto">
          <Select value={d.projectId ?? ""} onChange={(e) => set({ projectId: e.target.value || undefined })}>
            <option value="">Nessuno</option>
            {projectOptions(projects, (p) => p.status !== "archived" || p.id === d.projectId).map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Interfaccia web (se diversa da https://IP)">
          <Input value={d.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://10.10.0.1:8443" />
        </Field>
        <Field label="Fine supporto / garanzia">
          <Input type="date" value={d.supportUntil ?? ""} onChange={(e) => set({ supportUntil: e.target.value || undefined })} />
        </Field>
        <Field label="Note" className="col-span-2">
          <Textarea value={d.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} placeholder="Contratto, referente, credenziali in KeePass alla voce…, particolarità della configurazione" />
        </Field>
        {warnings.filter((w) => w !== "IP di gestione non valido").length > 0 && (
          <div className="col-span-2 flex flex-wrap items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-700 dark:text-amber-300">
            <TriangleAlert size={14} className="mt-0.5 shrink-0" />
            <span className="min-w-0 flex-1">{warnings.filter((w) => w !== "IP di gestione non valido").join(" · ")}</span>
            {clashes.length > 0 && (
              <Button
                size="sm"
                onClick={() => {
                  const name = suggestClusterName([d, ...clashes]);
                  set({ haCluster: name });
                  setHaPeers(clashes.map((c) => c.id));
                  toast("info", `Cluster HA «${name}» con ${clashes.map((c) => c.name).join(", ")}: si applica al salvataggio`);
                }}
                title="Gli IP in comune sono dovuti all'alta affidabilità: metti gli apparati nello stesso cluster HA"
              >
                È in HA con {clashes.map((c) => c.name || c.mgmtIp).join(", ")}
              </Button>
            )}
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/** Dove compare il dispositivo: appunti che lo collegano con [[...]], diagrammi, attività che citano l'hostname. */
function DeviceReferences({ device, onNavigate }: { device: Device; onNavigate: () => void }) {
  const notesMap = useHub((s) => s.notes);
  const diagramsMap = useHub((s) => s.diagrams);
  const tasksMap = useHub((s) => s.tasks);
  const navigate = useUi((s) => s.navigate);
  const openEditor = useUi((s) => s.openEditor);
  const refs = useMemo(() => {
    const notes = list(notesMap).filter((n) => deviceRefsOf(n).includes(device.id));
    const diagrams = list(diagramsMap).filter((g) => {
      const nodes = (g.scene as { nodes?: { data?: { deviceId?: string } }[] } | undefined)?.nodes;
      return Array.isArray(nodes) && nodes.some((n) => n.data?.deviceId === device.id);
    });
    const host = device.name.trim();
    const ip = ipOnly(device.mgmtIp);
    const re = host.length >= 3 ? new RegExp(`(^|[^\\w-])${host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w-])`, "i") : null;
    const tasks = list(tasksMap).filter((t) => t.status !== "cancelled" && ((re && re.test(`${t.title} ${t.notes}`)) || (ip && isIPv4(ip) && `${t.title} ${t.notes}`.includes(ip))));
    return { notes, diagrams, tasks };
  }, [notesMap, diagramsMap, tasksMap, device.id, device.name, device.mgmtIp]);
  const total = refs.notes.length + refs.diagrams.length + refs.tasks.length;
  const Chip = ({ icon, label, onClick, done }: { icon: ReactNode; label: string; onClick: () => void; done?: boolean }) => (
    <button type="button" onClick={onClick} className={clsx("flex max-w-full items-center gap-1.5 rounded-lg border border-line bg-panel px-2 py-1 text-left text-[12.5px] hover:border-accent/50 hover:bg-accent-soft", done && "text-muted line-through")}>
      <span className="shrink-0 text-muted">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
  return (
    <div className="col-span-2 rounded-xl border border-line bg-panel-2/60 p-3" aria-label="Riferimenti al dispositivo">
      <div className="mb-2 flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted">
        <Link2 size={13} /> Dove compare <span className="font-normal normal-case tracking-normal text-faint">{total ? `${total} riferimenti` : ""}</span>
      </div>
      {total === 0 ? (
        <div className="text-[12.5px] text-faint">Ancora da nessuna parte. In una pagina scrivi «[[{device.name || "hostname"}» per collegarla, oppure trascinalo in un diagramma dalla scheda «Inventario» della tavolozza.</div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {refs.notes.map((n) => (
            <Chip key={n.id} icon={<FileText size={13} />} label={n.title || "Senza titolo"} onClick={() => (onNavigate(), navigate({ page: "notes", id: n.id }))} />
          ))}
          {refs.diagrams.map((g) => (
            <Chip key={g.id} icon={<Workflow size={13} />} label={g.title || "Diagramma"} onClick={() => (onNavigate(), navigate({ page: "diagram", id: g.id }))} />
          ))}
          {refs.tasks.map((t) => (
            <Chip key={t.id} icon={<CheckSquare size={13} />} label={t.title} done={t.status === "done"} onClick={() => (onNavigate(), openEditor({ collection: "tasks", id: t.id }))} />
          ))}
        </div>
      )}
    </div>
  );
}

function withoutMeta(d: Device): Partial<Device> {
  const { id: _id, rev: _rev, createdAt: _c, updatedAt: _u, ...rest } = d;
  void _id, void _rev, void _c, void _u;
  return rest;
}

/** IP successivo (per duplicare rapidamente switch/AP in serie). */
function nextIp(v: string): string {
  const [ip, pfx] = v.trim().split("/");
  if (!isIPv4(ip)) return "";
  const p = ip.split(".").map(Number);
  if (p[3] >= 254) return "";
  p[3]++;
  return p.join(".") + (pfx ? "/" + pfx : "");
}

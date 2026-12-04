import clsx from "clsx";
import { ChevronRight, Copy, Network, Pencil, Plus, Save, Search, Trash2, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { IFACE_ROLES } from "../core/devices";
import { blankSubnet, firstFree, ipamReport, parseNet, type IpSubnet, type SubnetReport } from "../core/ipam";
import { projectOptions, projectPath, withDescendants } from "../core/projectTree";
import { norm } from "../core/search";
import { cidr as fmtCidr, inSubnet, ipv4, parseIPv4 } from "../core/subnet";
import { list, useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { Button, Field, Input, Modal, Select, Textarea } from "./ui";

const ROLE_STYLE: Record<string, { label: string; color: string }> = {
  ...Object.fromEntries(IFACE_ROLES.map((r) => [r.id, { label: r.label, color: r.color }])),
  gateway: { label: "Gateway", color: "#10b981" },
  reserved: { label: "Riservato", color: "#94a3b8" },
};

const copy = (t: string, what = "Copiato") => void navigator.clipboard.writeText(t).then(() => toast("success", what));

/** IPAM: sottoreti del progetto (o di tutti) con indirizzi usati, liberi e conflitti. */
export function IpamView({ projectId }: { projectId?: string }) {
  const subnetsMap = useHub((s) => s.subnets);
  const devicesMap = useHub((s) => s.devices);
  const projects = useHub((s) => s.projects);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<IpSubnet | null>(null);
  const scope = useMemo(() => (projectId ? withDescendants(projectId, projects) : null), [projectId, projects]);
  const subnets = useMemo(() => list(subnetsMap).filter((s) => !scope || (s.projectId && scope.includes(s.projectId))), [subnetsMap, scope]);
  const devices = useMemo(() => list(devicesMap).filter((d) => !scope || (d.projectId && scope.includes(d.projectId))), [devicesMap, scope]);
  const reports = useMemo(() => ipamReport(subnets, devices), [subnets, devices]);
  const shown = useMemo(() => {
    const t = norm(q.trim());
    if (!t) return reports;
    const ip = parseIPv4(q.trim());
    return reports.filter((r) => (ip !== null && inSubnet(ip, r.network, r.prefix)) || norm(`${r.cidr} ${r.subnet?.name ?? ""} ${r.subnet?.vlan ?? ""} ${r.subnet?.description ?? ""} ${r.uses.map((u) => `${ipv4(u.ip)} ${u.deviceName} ${u.iface} ${u.peer}`).join(" ")}`).includes(t));
  }, [reports, q]);
  const conflicts = reports.reduce((a, r) => a + r.conflicts.length, 0);
  const discovered = reports.filter((r) => r.discovered).length;
  const toggle = (k: string) => setOpen((s) => (s.has(k) ? new Set([...s].filter((x) => x !== k)) : new Set([...s, k])));
  const keyOf = (r: SubnetReport) => r.subnet?.id ?? r.cidr;

  return (
    <div className="flex flex-col gap-3" aria-label="IPAM">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-72">
          <Search size={13} className="absolute left-2.5 top-2.5 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca rete, IP, VLAN, apparato…" className="pl-7" aria-label="Cerca nell'IPAM" />
        </div>
        <span className="rounded-full bg-panel-2 px-2.5 py-1 text-[12px] text-muted">
          {subnets.length} sottoreti{discovered ? ` · ${discovered} rilevate dalle interfacce` : ""}
        </span>
        {conflicts > 0 && (
          <span className="flex items-center gap-1 rounded-full bg-red-500/10 px-2.5 py-1 text-[12px] font-semibold text-red-600">
            <TriangleAlert size={12} /> {conflicts} IP in conflitto
          </span>
        )}
        <span className="flex-1" />
        <Button variant="primary" onClick={() => setEditing(blankSubnet({ projectId }))}>
          <Plus size={15} /> Nuova sottorete
        </Button>
      </div>

      {reports.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
          <div className="grad flex h-12 w-12 items-center justify-center rounded-2xl text-white">
            <Network size={22} />
          </div>
          <div className="mt-1 text-[15px] font-semibold">Nessuna sottorete</div>
          <div className="max-w-md text-[13px] text-muted">Definisci le reti del progetto (VLAN, gateway, DHCP, indirizzi riservati) oppure aggiungi le interfacce ai dispositivi: le reti usate compaiono qui da sole, con IP liberi e conflitti.</div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {shown.map((r) => {
            const k = keyOf(r);
            const isOpen = open.has(k) || (!!q.trim() && shown.length <= 3);
            const pct = r.usable ? Math.min(100, Math.round((r.used / r.usable) * 100)) : 0;
            const ff = firstFree(r);
            return (
              <section key={k} data-subnet={r.cidr} className={clsx("card overflow-hidden", r.discovered && "border-dashed")}>
                <div role="button" tabIndex={0} aria-expanded={isOpen} onClick={() => toggle(k)} onKeyDown={(e) => e.key === "Enter" && toggle(k)} className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-panel-2/60">
                  <ChevronRight size={15} className={clsx("shrink-0 text-faint transition-transform", isOpen && "rotate-90")} />
                  <div className="w-44 shrink-0">
                    <div className="font-mono text-[14px] font-semibold">{r.cidr}</div>
                    <div className="truncate text-[12px] text-muted">{r.subnet?.name || (r.discovered ? "Rilevata dalle interfacce" : "—")}</div>
                  </div>
                  <div className="flex w-28 shrink-0 flex-wrap gap-1">
                    {(r.subnet?.vlan || r.uses.find((u) => u.vlan)?.vlan) && <span className="rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent">VLAN {r.subnet?.vlan || r.uses.find((u) => u.vlan)?.vlan}</span>}
                    {r.discovered && <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700">non definita</span>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between text-[11.5px] text-muted">
                      <span>
                        <b className="text-text">{r.used}</b> usati su {r.usable}
                        {r.dhcp ? ` · DHCP ${r.dhcp.to - r.dhcp.from + 1}` : ""}
                      </span>
                      <span>{r.free} liberi</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-panel-2">
                      <div className={clsx("h-full rounded-full", pct > 90 ? "bg-red-500" : pct > 70 ? "bg-amber-500" : "bg-accent")} style={{ width: `${Math.max(pct, r.used ? 2 : 0)}%` }} />
                    </div>
                  </div>
                  {r.conflicts.length > 0 && (
                    <span title={`IP usati due volte: ${r.conflicts.map(ipv4).join(", ")}`} className="flex shrink-0 items-center gap-1 text-[12px] font-semibold text-red-600">
                      <TriangleAlert size={13} /> {r.conflicts.length}
                    </span>
                  )}
                  {ff !== null && (
                    <button type="button" onClick={(e) => (e.stopPropagation(), copy(ipv4(ff), `${ipv4(ff)} copiato`))} title="Copia il primo IP libero (fuori DHCP)" className="flex shrink-0 items-center gap-1 rounded-md border border-line px-2 py-1 font-mono text-[11.5px] hover:border-accent/50">
                      <Copy size={11} /> {ipv4(ff)}
                    </button>
                  )}
                  {r.subnet ? (
                    <button type="button" aria-label={`Modifica ${r.cidr}`} onClick={(e) => (e.stopPropagation(), setEditing(r.subnet!))} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-text">
                      <Pencil size={13} />
                    </button>
                  ) : (
                    <button type="button" title="Salva come sottorete del progetto" aria-label={`Salva ${r.cidr}`} onClick={(e) => (e.stopPropagation(), setEditing(blankSubnet({ cidr: r.cidr, projectId, vlan: r.uses.find((u) => u.vlan)?.vlan ?? "" })))} className="flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[12px] font-medium text-accent hover:bg-accent-soft">
                      <Save size={12} /> Salva
                    </button>
                  )}
                </div>
                {isOpen && <SubnetTable r={r} showProject={!projectId} projectName={(id) => (id && projects[id] ? projectPath(projects[id], projects) : "")} devicesProject={(id) => devicesMap[id]?.projectId} />}
              </section>
            );
          })}
          {shown.length === 0 && <div className="py-6 text-center text-[13px] text-muted">Nessuna rete corrisponde alla ricerca.</div>}
        </div>
      )}
      {editing && <SubnetEditor key={editing.id} subnet={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function SubnetTable({ r, showProject, projectName, devicesProject }: { r: SubnetReport; showProject: boolean; projectName: (id?: string) => string; devicesProject: (id: string) => string | undefined }) {
  const navigate = useUi((s) => s.navigate);
  type Row = { kind: "use"; ip: number; u: SubnetReport["uses"][number] } | { kind: "free" | "dhcp"; ip: number; to: number };
  const rows: Row[] = [
    ...r.uses.map((u) => ({ kind: "use" as const, ip: u.ip, u })),
    ...r.freeRanges.map((f) => ({ kind: "free" as const, ip: f.from, to: f.to })),
    ...(r.dhcp ? [{ kind: "dhcp" as const, ip: r.dhcp.from, to: r.dhcp.to }] : []),
  ].sort((a, b) => a.ip - b.ip || (a.kind === "use" ? -1 : 1));
  return (
    <div className="border-t border-line">
      {r.subnet?.description && <div className="px-4 pt-2 text-[12.5px] text-muted">{r.subnet.description}</div>}
      <div className="px-4 py-1.5 font-mono text-[11.5px] text-faint">
        rete {ipv4(r.network)} · host {ipv4(r.first)} – {ipv4(r.last)}
        {r.subnet?.gateway ? ` · gw ${r.subnet.gateway}` : ""}
      </div>
      <table className="w-full border-collapse text-[12.5px]">
        <tbody>
          {rows.map((row, i) =>
            row.kind === "use" ? (
              <tr key={`u${i}`} className={clsx("border-t border-line/60", r.conflicts.includes(row.ip) && "bg-red-500/5")}>
                <td className="w-40 px-4 py-1.5 font-mono">
                  {ipv4(row.ip)}
                  {r.conflicts.includes(row.ip) && <TriangleAlert size={12} className="ml-1 inline text-red-600" />}
                </td>
                <td className="px-2 py-1.5">
                  {row.u.deviceId ? (
                    <button type="button" onClick={() => navigate({ page: "network", id: row.u.deviceId })} className="font-semibold hover:text-accent hover:underline">
                      {row.u.deviceName}
                    </button>
                  ) : (
                    <span className="font-medium">{row.u.deviceName}</span>
                  )}
                  {row.u.iface && <span className="ml-1.5 font-mono text-[11.5px] text-muted">{row.u.iface}</span>}
                </td>
                <td className="w-32 px-2 py-1.5">
                  <span className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold" style={{ color: ROLE_STYLE[row.u.role]?.color, background: `color-mix(in srgb, ${ROLE_STYLE[row.u.role]?.color} 12%, transparent)` }}>
                    {ROLE_STYLE[row.u.role]?.label}
                  </span>
                </td>
                <td className="w-20 px-2 py-1.5 font-mono text-[11.5px] text-muted">{row.u.vlan && `vlan ${row.u.vlan}`}</td>
                <td className="px-2 py-1.5 text-[12px] text-muted">{row.u.peer && `→ ${row.u.peer}`}</td>
                {showProject && <td className="px-4 py-1.5 text-right text-[11.5px] text-faint">{row.u.deviceId ? projectName(devicesProject(row.u.deviceId)) : ""}</td>}
              </tr>
            ) : (
              <tr key={`f${i}`} className="border-t border-line/60 text-muted">
                <td className="px-4 py-1.5 font-mono text-[12px]" colSpan={2}>
                  {ipv4(row.ip)}
                  {row.to !== row.ip ? ` – ${ipv4(row.to)}` : ""}
                </td>
                <td className="px-2 py-1.5" colSpan={showProject ? 4 : 3}>
                  <span className={clsx("rounded-md px-1.5 py-0.5 text-[11px] font-semibold", row.kind === "dhcp" ? "bg-sky-500/10 text-sky-700" : "bg-emerald-500/10 text-emerald-700")}>
                    {row.kind === "dhcp" ? "DHCP" : "liberi"} · {row.to - row.ip + 1}
                  </span>
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
      {r.mismatches.length > 0 && (
        <div className="flex items-start gap-1.5 border-t border-line bg-amber-500/5 px-4 py-2 text-[12px] text-amber-700">
          <TriangleAlert size={13} className="mt-0.5 shrink-0" />
          Prefisso diverso da /{r.prefix}: {r.mismatches.map((m) => `${m.deviceName} ${ipv4(m.ip)}/${m.prefix}`).join(", ")}
        </div>
      )}
    </div>
  );
}

function SubnetEditor({ subnet, onClose }: { subnet: IpSubnet; onClose: () => void }) {
  const projects = useHub((s) => s.projects);
  const existing = useHub((s) => s.subnets[subnet.id]);
  const confirm = useUi((s) => s.confirm);
  const [x, setX] = useState<IpSubnet>(subnet);
  const set = (p: Partial<IpSubnet>) => setX((v) => ({ ...v, ...p }));
  const net = parseNet(x.cidr);
  const save = async () => {
    if (!net) return toast("error", "Rete non valida: scrivi ad esempio 10.20.0.0/24");
    const clean = { ...x, cidr: fmtCidr(net.network, net.prefix) };
    if (existing) await useHub.getState().updateSubnet(x.id, clean);
    else await useHub.getState().addSubnet(clean);
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={existing ? `Sottorete ${subnet.cidr}` : "Nuova sottorete"}
      width={620}
      footer={
        <>
          {existing && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={async () => {
                if (!(await confirm({ title: "Eliminare la sottorete?", message: `${x.cidr} finirà nel cestino. Le interfacce dei dispositivi non cambiano.`, confirmLabel: "Elimina", danger: true }))) return;
                await useHub.getState().remove("subnets", x.id, "Sottorete");
                onClose();
              }}
            >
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
      <form className="grid grid-cols-2 gap-x-4 gap-y-3" onSubmit={(e) => (e.preventDefault(), void save())}>
        <Field label="Rete (CIDR)" hint={x.cidr && !net ? "Formato: 10.20.0.0/24" : net ? `${2 ** (32 - net.prefix)} indirizzi` : undefined}>
          <Input autoFocus value={x.cidr} onChange={(e) => set({ cidr: e.target.value })} placeholder="10.20.0.0/24" className="font-mono" />
        </Field>
        <Field label="Nome">
          <Input value={x.name} onChange={(e) => set({ name: e.target.value })} placeholder="es. Management, Utenti piano 2, Transit ISP" />
        </Field>
        <Field label="VLAN">
          <Input value={x.vlan} onChange={(e) => set({ vlan: e.target.value })} placeholder="es. 100" className="font-mono" />
        </Field>
        <Field label="Gateway">
          <Input value={x.gateway} onChange={(e) => set({ gateway: e.target.value })} placeholder="es. 10.20.0.1" className="font-mono" />
        </Field>
        <Field label="Intervallo DHCP">
          <Input value={x.dhcp} onChange={(e) => set({ dhcp: e.target.value })} placeholder="10.20.0.100-10.20.0.199" className="font-mono" />
        </Field>
        <Field label="Progetto">
          <Select value={x.projectId ?? ""} onChange={(e) => set({ projectId: e.target.value || undefined })}>
            <option value="">Nessuno</option>
            {projectOptions(projects, (p) => p.status !== "archived" || p.id === x.projectId).map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Indirizzi riservati (uno per riga: IP e descrizione)" className="col-span-2">
          <Textarea rows={3} value={x.reserved} onChange={(e) => set({ reserved: e.target.value })} placeholder={"10.20.0.250 stampante piano 2\n10.20.0.251 NVR"} className="font-mono text-[12px]" />
        </Field>
        <Field label="Descrizione" className="col-span-2">
          <Textarea rows={2} value={x.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

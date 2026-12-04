/** Schede «Interfacce» e «Credenziali» della scheda dispositivo. */
import clsx from "clsx";
import { ClipboardPaste, Copy, Eye, EyeOff, KeyRound, Lock, Plus, ShieldAlert, SquareTerminal, Trash2, Wand2 } from "lucide-react";
import { useMemo, useState } from "react";
import { CRED_KINDS, IFACE_ROLES, parseIfaceList, type CredKind, type Device, type DeviceCredential, type DeviceInterface, type IfaceRole } from "../core/devices";
import { newId } from "../core/ids";
import { parseHostCidr } from "../core/ipam";
import { backend } from "../lib/backend";
import { connectSsh, copySecret, generatePassword } from "../lib/ssh";
import { list, useHub } from "../store/hub";
import { useUi } from "../store/ui";
import { Button, Textarea } from "./ui";

const cell = "h-8 rounded-md border border-line bg-panel px-2 text-[12.5px] outline-none focus:border-accent";

export function InterfacesEditor({ value, onChange, selfName }: { value: DeviceInterface[]; onChange: (v: DeviceInterface[]) => void; selfName: string }) {
  const devices = useHub((s) => s.devices);
  const [paste, setPaste] = useState<string | null>(null);
  const names = useMemo(() => list(devices).map((d) => d.name).filter((n) => n && n !== selfName), [devices, selfName]);
  const upd = (id: string, patch: Partial<DeviceInterface>) => onChange(value.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const add = (role: IfaceRole = "service") => onChange([...value, { id: newId(), name: "", ip: "", vlan: "", role, peer: "", description: "" }]);
  return (
    <div className="flex flex-col gap-2" aria-label="Interfacce">
      <p className="text-[12.5px] text-muted">
        Tutti gli indirizzi oltre a quello di management: servizi, VIP, HA e collegamenti punto-punto (con VLAN e apparato all'altro capo). Finiscono nell'IPAM del progetto, che segnala sovrapposizioni e IP liberi.
      </p>
      {value.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[760px] border-collapse text-[12.5px]">
            <thead className="bg-panel-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted">
              <tr>
                <th className="px-2 py-1.5 text-left">Nome</th>
                <th className="px-2 py-1.5 text-left">IP / prefisso</th>
                <th className="w-20 px-2 py-1.5 text-left">VLAN</th>
                <th className="w-36 px-2 py-1.5 text-left">Ruolo</th>
                <th className="px-2 py-1.5 text-left">Altro capo / note</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {value.map((i) => {
                const bad = i.ip.trim() !== "" && !parseHostCidr(i.ip) && !i.ip.includes(":");
                return (
                  <tr key={i.id} data-iface={i.id} className="border-t border-line/70">
                    <td className="p-1">
                      <input aria-label="Nome interfaccia" value={i.name} onChange={(e) => upd(i.id, { name: e.target.value })} placeholder="port1, vlan100…" className={clsx(cell, "w-full font-mono")} />
                    </td>
                    <td className="p-1">
                      <input aria-label="IP interfaccia" aria-invalid={bad} value={i.ip} onChange={(e) => upd(i.id, { ip: e.target.value })} placeholder="10.255.0.1/30" className={clsx(cell, "w-full font-mono", bad && "border-danger")} />
                    </td>
                    <td className="p-1">
                      <input aria-label="VLAN interfaccia" value={i.vlan} onChange={(e) => upd(i.id, { vlan: e.target.value })} placeholder="100" className={clsx(cell, "w-full font-mono")} />
                    </td>
                    <td className="p-1">
                      <select aria-label="Ruolo interfaccia" value={i.role} onChange={(e) => upd(i.id, { role: e.target.value as IfaceRole })} className={clsx(cell, "w-full")}>
                        {IFACE_ROLES.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-1">
                      <div className="flex gap-1">
                        <input aria-label="Altro capo" list="ph-peers" value={i.peer} onChange={(e) => upd(i.id, { peer: e.target.value })} placeholder={i.role === "p2p" ? "apparato remoto" : "—"} className={clsx(cell, "w-32")} />
                        <input aria-label="Descrizione interfaccia" value={i.description} onChange={(e) => upd(i.id, { description: e.target.value })} placeholder="descrizione" className={clsx(cell, "min-w-0 flex-1")} />
                      </div>
                    </td>
                    <td className="p-1 text-center">
                      <button type="button" aria-label="Elimina interfaccia" onClick={() => onChange(value.filter((x) => x.id !== i.id))} className="flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-danger">
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <datalist id="ph-peers">
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => add()}>
          <Plus size={14} /> Aggiungi interfaccia
        </Button>
        <Button onClick={() => add("p2p")}>
          <Plus size={14} /> Punto-punto
        </Button>
        <Button onClick={() => setPaste(paste === null ? "" : null)}>
          <ClipboardPaste size={14} /> Incolla elenco
        </Button>
      </div>
      {paste !== null && (
        <div className="rounded-xl border border-line bg-panel-2/60 p-3">
          <div className="mb-1.5 text-[12px] text-muted">
            Una per riga o separate da «;». Formato: <span className="font-mono">nome=IP/prefisso@VLAN&gt;apparato</span>, ad esempio <span className="font-mono">port5=10.255.0.1/30@120&gt;RTR-ISP</span>. Bastano anche solo gli IP.
          </div>
          <Textarea autoFocus rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Elenco interfacce da incollare" className="font-mono text-[12px]" />
          <div className="mt-2 flex justify-end gap-2">
            <Button onClick={() => setPaste(null)}>Annulla</Button>
            <Button
              variant="primary"
              onClick={() => {
                const parsed = parseIfaceList(paste);
                onChange([...value, ...parsed]);
                setPaste(null);
              }}
            >
              Aggiungi {parseIfaceList(paste).length || ""}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function PasswordField({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex min-w-0 flex-1 gap-1">
      <input aria-label="Password" type={show ? "text" : "password"} autoComplete="new-password" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} placeholder="password" className={clsx(cell, "min-w-0 flex-1 font-mono")} />
      <button type="button" disabled={disabled || !value} title={show ? "Nascondi" : "Mostra"} aria-label={show ? "Nascondi password" : "Mostra password"} onClick={() => setShow(!show)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line text-muted hover:text-text disabled:opacity-40">
        {show ? <EyeOff size={13} /> : <Eye size={13} />}
      </button>
      <button type="button" disabled={disabled || !value} title="Copia (si cancella dagli appunti dopo 45 s)" aria-label="Copia password" onClick={() => void copySecret(value)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line text-muted hover:text-text disabled:opacity-40">
        <Copy size={13} />
      </button>
      <button type="button" disabled={disabled} title="Genera una password robusta" aria-label="Genera password" onClick={() => (onChange(generatePassword()), setShow(true))} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line text-muted hover:text-text disabled:opacity-40">
        <Wand2 size={13} />
      </button>
    </div>
  );
}

/** Le password si possono salvare solo con la cartella dati cifrata (nell'app desktop). */
export function useCredentialsAllowed(): boolean {
  const vault = useHub((s) => s.vault);
  return !backend().isDesktop || !!vault?.encrypted;
}

export function CredentialsEditor({ device, value, onChange }: { device: Device; value: DeviceCredential[]; onChange: (v: DeviceCredential[]) => void }) {
  const allowed = useCredentialsAllowed();
  const navigate = useUi((s) => s.navigate);
  const upd = (id: string, patch: Partial<DeviceCredential>) => onChange(value.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const add = (kind: CredKind) => onChange([...value, { id: newId(), label: "", kind, username: "", password: "", port: CRED_KINDS.find((k) => k.id === kind)?.port, notes: "" }]);
  return (
    <div className="flex flex-col gap-2" aria-label="Credenziali">
      {!allowed ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[12.5px]">
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-600" />
          <div className="flex-1">
            <div className="font-semibold text-text">Per salvare le password attiva la cifratura dei dati</div>
            <div className="mt-0.5 text-muted">Le credenziali finirebbero in chiaro nella cartella (e in OneDrive). Con la cifratura attiva vengono protette dalla tua password insieme a tutto il resto.</div>
            <button type="button" onClick={() => navigate({ page: "settings" })} className="mt-2 font-semibold text-accent hover:underline">
              Vai a Impostazioni › Sicurezza e cifratura
            </button>
          </div>
        </div>
      ) : (
        <p className="flex items-center gap-1.5 text-[12.5px] text-muted">
          <Lock size={13} className="text-emerald-600" /> Protette dalla cifratura dei dati. Copiando una password, viene cancellata dagli appunti dopo 45 secondi.
        </p>
      )}
      {value.map((c) => (
        <div key={c.id} data-credential={c.id} className="rounded-xl border border-line bg-panel p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <select aria-label="Tipo di accesso" value={c.kind} disabled={!allowed} onChange={(e) => upd(c.id, { kind: e.target.value as CredKind, port: CRED_KINDS.find((k) => k.id === e.target.value)?.port })} className={clsx(cell, "w-32")}>
              {CRED_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
            <input aria-label="Etichetta credenziale" value={c.label} disabled={!allowed} onChange={(e) => upd(c.id, { label: e.target.value })} placeholder="es. admin locale" className={clsx(cell, "w-36")} />
            <input aria-label="Utente" autoComplete="off" value={c.username} disabled={!allowed} onChange={(e) => upd(c.id, { username: e.target.value })} placeholder="utente" className={clsx(cell, "w-36 font-mono")} />
            <PasswordField value={c.password} disabled={!allowed} onChange={(v) => upd(c.id, { password: v })} />
            <input aria-label="Porta" inputMode="numeric" value={c.port ?? ""} disabled={!allowed} onChange={(e) => upd(c.id, { port: Number(e.target.value) || undefined })} placeholder="porta" className={clsx(cell, "w-16 font-mono")} />
            {c.kind === "ssh" && (
              <button type="button" title="Apri SSH con questa credenziale" aria-label="Apri SSH con questa credenziale" onClick={() => void connectSsh(device, c)} className="flex h-8 items-center gap-1 rounded-md border border-accent/40 bg-accent-soft px-2 text-[12px] font-semibold text-accent hover:brightness-95">
                <SquareTerminal size={13} /> SSH
              </button>
            )}
            <button type="button" aria-label="Elimina credenziale" onClick={() => onChange(value.filter((x) => x.id !== c.id))} className="flex h-8 w-8 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-danger">
              <Trash2 size={13} />
            </button>
          </div>
          <input aria-label="Note credenziale" value={c.notes} disabled={!allowed} onChange={(e) => upd(c.id, { notes: e.target.value })} placeholder="note (es. community SNMP v3, chiave in KeePass, MFA…)" className={clsx(cell, "mt-1.5 w-full")} />
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!allowed} onClick={() => add("ssh")}>
          <KeyRound size={14} /> Aggiungi SSH
        </Button>
        <Button disabled={!allowed} onClick={() => add("https")}>
          <Plus size={14} /> Accesso web
        </Button>
        <Button disabled={!allowed} onClick={() => add("snmp")}>
          <Plus size={14} /> Altro
        </Button>
      </div>
    </div>
  );
}


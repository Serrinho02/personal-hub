/** Sezione «Rete»: calcolatore di subnet, subnetting, VLSM, aggregazione, IPv6 e tabella dei prefissi. */
import clsx from "clsx";
import { AlertTriangle, Check, CheckCircle2, ClipboardCopy, FilePlus2, Plus, Trash2, XCircle } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button, Input, Select, Textarea } from "../components/ui";
import {
  aggregate,
  blockSize,
  cidr,
  compressIPv6,
  eui64,
  expandIPv6,
  formatBig,
  inSubnet,
  ipv4,
  maskOf,
  parseCidr,
  parseCidr6,
  parseIPv4,
  parseIPv6,
  parseNetList,
  prefixForCount,
  prefixForHosts,
  rangeToCidrs,
  reversePtr,
  reversePtr6,
  split6,
  splitNetwork,
  subnet6Info,
  subnetInfo,
  summarize,
  toBinary,
  toHex,
  vlsm,
  wildcardOf,
  type Subnet,
  type VlsmRequest,
} from "../core/subnet";
import { useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";
import { DeviceInventory } from "../components/DeviceInventory";
import { IpamView } from "../components/IpamView";

type Tab = "calc" | "split" | "vlsm" | "aggr" | "v6" | "table" | "inventory" | "ipam";
const TABS: { id: Tab; label: string }[] = [
  { id: "calc", label: "Calcolatore" },
  { id: "split", label: "Subnetting" },
  { id: "vlsm", label: "VLSM" },
  { id: "aggr", label: "Aggregazione e intervalli" },
  { id: "v6", label: "IPv6" },
  { id: "table", label: "Tabella prefissi" },
  { id: "inventory", label: "Inventario dispositivi" },
  { id: "ipam", label: "IPAM" },
];

/** Stato salvato solo su questo PC (ultimi valori inseriti). */
function useLocal<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem("ph-net-" + key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (x: T) => {
    setV(x);
    try {
      localStorage.setItem("ph-net-" + key, JSON.stringify(x));
    } catch {
      /* preferenza solo locale */
    }
  };
  return [v, set] as const;
}

async function copy(text: string, what = "Copiato") {
  try {
    await navigator.clipboard.writeText(text);
    toast("success", what);
  } catch {
    toast("error", "Impossibile copiare negli appunti di sistema");
  }
}

const n = (x: number) => x.toLocaleString("it-IT");

// ------------------------------------------------------------------ elementi comuni

function Card({ title, children, actions, className }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={clsx("card p-5", className)}>
      {(title || actions) && (
        <div className="mb-3 flex items-center gap-2">
          <h2 className="flex-1 text-[14px] font-semibold">{title}</h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

function Row({ label, value, mono = true, hint }: { label: string; value: ReactNode; mono?: boolean; hint?: string }) {
  const text = typeof value === "string" || typeof value === "number" ? String(value) : undefined;
  return (
    <div className="group flex min-h-8 items-center gap-3 border-b border-line/60 py-1 last:border-0">
      <div className="w-40 shrink-0 text-[12.5px] text-muted">{label}</div>
      <div className={clsx("min-w-0 flex-1 break-all text-[13.5px]", mono && "font-mono")}>
        {value}
        {hint && <span className="ml-2 font-sans text-[11.5px] text-faint">{hint}</span>}
      </div>
      {text && (
        <button type="button" title="Copia" aria-label={`Copia ${label}`} onClick={() => copy(text, `${label} copiato`)} className="h-6 w-6 shrink-0 rounded text-faint opacity-0 hover:bg-hover hover:text-text group-hover:opacity-100">
          <ClipboardCopy size={13} className="mx-auto" />
        </button>
      )}
    </div>
  );
}

function Status({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <div className={clsx("flex items-center gap-2 rounded-lg px-3 py-2 text-[13px]", ok ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-red-500/10 text-red-700 dark:text-red-400")}>
      {ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
      {children}
    </div>
  );
}

function Warn({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-800 dark:text-amber-300">
      <AlertTriangle size={14} className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

/** Tabella di risultati con copia in CSV e salvataggio come appunto. */
function ResultTable({ title, head, rows, note, more }: { title: string; head: string[]; rows: (string | number)[][]; note?: string; more?: string }) {
  const addNote = useHub((s) => s.addNote);
  const navigate = useUi((s) => s.navigate);
  const csv = () => [head, ...rows].map((r) => r.map((c) => (/[;"\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(";")).join("\n");
  const save = async () => {
    const cell = (type: string, t: string | number) => ({ type, content: [{ type: "paragraph", content: String(t) ? [{ type: "text", text: String(t) }] : [] }] });
    const doc = {
      type: "doc",
      content: [
        ...(note ? [{ type: "paragraph", content: [{ type: "text", text: note }] }] : []),
        { type: "table", content: [{ type: "tableRow", content: head.map((h) => cell("tableHeader", h)) }, ...rows.slice(0, 1024).map((r) => ({ type: "tableRow", content: r.map((c) => cell("tableCell", c)) }))] },
      ],
    };
    const text = [note, csv()].filter(Boolean).join("\n");
    const created = await addNote({ title, doc, body: text, icon: "🌐", tags: ["rete"], order: Date.now() });
    if (created) {
      toast("success", "Salvato negli appunti");
      navigate({ page: "notes", id: created.id });
    }
  };
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="flex-1 text-[12.5px] text-muted">{more ?? `${n(rows.length)} righe`}</div>
        <Button size="sm" onClick={() => copy(csv(), "Tabella copiata (CSV, incollabile in Excel)")}>
          <ClipboardCopy size={13} /> Copia CSV
        </Button>
        <Button size="sm" onClick={save} title="Crea una pagina negli Appunti con questa tabella">
          <FilePlus2 size={13} /> Salva come appunto
        </Button>
      </div>
      <div className="max-h-[520px] overflow-auto rounded-lg border border-line">
        <table className="w-full border-collapse text-[12.5px]">
          <thead className="sticky top-0 bg-panel-2">
            <tr>
              {head.map((h) => (
                <th key={h} className="whitespace-nowrap border-b border-line px-3 py-2 text-left font-semibold text-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="hover:bg-hover">
                {r.map((c, j) => (
                  <td key={j} className={clsx("whitespace-nowrap border-b border-line/50 px-3 py-1.5", typeof c === "number" || /^[\d.:/a-f]+$/i.test(String(c)) ? "font-mono" : "")}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BinaryLine({ label, value, prefix }: { label: string; value: number; prefix: number }) {
  const bits = toBinary(value);
  let count = 0;
  return (
    <div className="flex items-center gap-3 font-mono text-[12.5px]">
      <span className="w-24 shrink-0 font-sans text-muted">{label}</span>
      <span>
        {bits.split("").map((b, i) => {
          if (b === ".") return <span key={i} className="text-faint">.</span>;
          const net = count++ < prefix;
          return (
            <span key={i} className={net ? "text-accent" : "text-amber-600 dark:text-amber-400"}>
              {b}
            </span>
          );
        })}
      </span>
    </div>
  );
}

// ------------------------------------------------------------------ calcolatore

function Calculator() {
  const [input, setInput] = useLocal("calc", "192.168.10.77/26");
  const [check, setCheck] = useLocal("check", "");
  const parsed = parseCidr(input);
  const info = parsed ? subnetInfo(parsed.ip, parsed.prefix) : null;
  const setPrefix = (p: number) => parsed && setInput(`${ipv4(parsed.ip)}/${p}`);
  const checkIp = check.trim() ? parseIPv4(check) : undefined;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex flex-col gap-5">
        <Card>
          <label className="mb-1.5 block text-[12.5px] font-medium text-muted" htmlFor="net-calc">
            Indirizzo IPv4 e prefisso
          </label>
          <Input id="net-calc" value={input} onChange={(e) => setInput(e.target.value)} placeholder="es. 10.20.30.40/22 oppure 10.20.30.40 255.255.252.0" className="h-11 font-mono text-[16px]" autoFocus spellCheck={false} />
          <div className="mt-1.5 text-[11.5px] text-faint">Accetta /prefisso, maschera (255.255.255.0) o wildcard (0.0.0.255). Senza prefisso usa la classe.</div>
          {parsed && (
            <div className="mt-4 flex items-center gap-3">
              <span className="w-10 font-mono text-[13px] font-semibold text-accent">/{parsed.prefix}</span>
              <input type="range" min={0} max={32} value={parsed.prefix} onChange={(e) => setPrefix(Number(e.target.value))} aria-label="Prefisso" className="flex-1 accent-[var(--accent)]" />
            </div>
          )}
        </Card>
        {!info ? (
          input.trim() && <Status ok={false}>Indirizzo non valido. Esempi: 192.168.1.10/24 · 10.0.0.1 255.255.0.0</Status>
        ) : (
          <>
            {parsed?.implicit && <Warn>Prefisso non indicato: uso quello della classe {info.cls} (/{info.prefix}).</Warn>}
            {info.isNetwork && <Warn>L'indirizzo scritto è l'indirizzo di rete: non si può assegnare a un host.</Warn>}
            {info.isBroadcast && <Warn>L'indirizzo scritto è il broadcast della subnet: non si può assegnare a un host.</Warn>}
            <Card title={<span className="font-mono">{cidr(info.network, info.prefix)}</span>}>
              <Row label="Indirizzo" value={ipv4(info.ip)} />
              <Row label="Indirizzo di rete" value={ipv4(info.network)} />
              <Row label="Broadcast" value={info.prefix >= 31 ? "—" : ipv4(info.broadcast)} hint={info.prefix === 31 ? "/31 punto-punto (RFC 3021)" : undefined} />
              <Row label="Primo host" value={ipv4(info.firstHost)} />
              <Row label="Ultimo host" value={ipv4(info.lastHost)} />
              <Row label="Host utilizzabili" value={n(info.usable)} />
              <Row label="Indirizzi totali" value={n(info.total)} />
              <Row label="Maschera" value={ipv4(info.mask)} />
              <Row label="Wildcard (ACL/OSPF)" value={ipv4(info.wildcard)} />
              <Row label="Notazione CIDR" value={cidr(info.network, info.prefix)} />
              <Row label="Classe" value={info.cls} mono={false} />
              <Row label="Tipo" value={info.kind} mono={false} />
              <Row label="Zona inversa (PTR)" value={reversePtr(info.ip)} />
              <Row label="Esadecimale" value={toHex(info.ip)} />
              <Row label="Intero" value={String(info.ip)} />
            </Card>
            <Card title="Binario" actions={<span className="text-[11.5px] text-faint"><span className="text-accent">rete</span> · <span className="text-amber-600 dark:text-amber-400">host</span></span>}>
              <div className="flex flex-col gap-1.5 overflow-x-auto">
                <BinaryLine label="Indirizzo" value={info.ip} prefix={info.prefix} />
                <BinaryLine label="Maschera" value={info.mask} prefix={info.prefix} />
                <BinaryLine label="Rete" value={info.network} prefix={info.prefix} />
                <BinaryLine label="Broadcast" value={info.broadcast} prefix={info.prefix} />
              </div>
            </Card>
          </>
        )}
      </div>
      <div className="flex flex-col gap-5">
        {info && (
          <Card title="Appartiene a questa subnet?">
            <Input value={check} onChange={(e) => setCheck(e.target.value)} placeholder="Indirizzo da verificare" className="font-mono" spellCheck={false} aria-label="Indirizzo da verificare" />
            {checkIp === null && <div className="mt-2 text-[12px] text-red-600">Indirizzo non valido</div>}
            {typeof checkIp === "number" && (
              <div className="mt-3">
                <Status ok={inSubnet(checkIp, info.network, info.prefix)}>
                  {inSubnet(checkIp, info.network, info.prefix) ? `Sì, è in ${cidr(info.network, info.prefix)}` : `No: è in ${cidr((checkIp & info.mask) >>> 0, info.prefix)}`}
                </Status>
              </div>
            )}
          </Card>
        )}
        {info && info.prefix > 0 && (
          <Card title="Subnet vicine">
            {[-2, -1, 0, 1, 2].map((d) => {
              const size = blockSize(info.prefix);
              const net = info.network + d * size;
              if (net < 0 || net > 0xffffffff) return null;
              return (
                <button key={d} type="button" onClick={() => setInput(`${ipv4(net)}/${info.prefix}`)} className={clsx("flex w-full items-center justify-between rounded-md px-2 py-1.5 font-mono text-[12.5px]", d === 0 ? "bg-accent-soft font-semibold text-accent" : "hover:bg-hover")}>
                  <span>{cidr(net, info.prefix)}</span>
                  <span className="font-sans text-[11.5px] text-faint">{d === 0 ? "attuale" : d < 0 ? "precedente" : "successiva"}</span>
                </button>
              );
            })}
          </Card>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ subnetting a dimensione fissa

function Splitter() {
  const [input, setInput] = useLocal("split", "10.10.0.0/22");
  const [mode, setMode] = useLocal<"count" | "hosts" | "prefix">("split-mode", "count");
  const [value, setValue] = useLocal("split-value", "8");
  const parsed = parseCidr(input);
  const v = Number(value);
  const newPrefix = !parsed || !Number.isFinite(v) || v < 0 ? null : mode === "count" ? prefixForCount(parsed.prefix, Math.max(1, Math.floor(v))) : mode === "hosts" ? prefixForHosts(Math.floor(v)) : Math.floor(v);
  const error = !parsed ? "Rete non valida" : newPrefix === null ? "Valore non valido" : newPrefix > 32 ? "Non ci sono abbastanza indirizzi per tante subnet" : newPrefix < parsed.prefix ? `Servono subnet più grandi della rete di partenza (/${newPrefix} < /${parsed.prefix})` : null;
  const result = useMemo(() => (!error && parsed && newPrefix !== null ? splitNetwork(parsed.ip, parsed.prefix, newPrefix, 4096) : null), [error, parsed?.ip, parsed?.prefix, newPrefix]); // eslint-disable-line react-hooks/exhaustive-deps
  const per = newPrefix !== null && newPrefix <= 32 ? subnetInfo(0, newPrefix) : null;

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_200px_140px]">
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-muted" htmlFor="net-split">
              Rete da suddividere
            </label>
            <Input id="net-split" value={input} onChange={(e) => setInput(e.target.value)} className="h-10 font-mono text-[15px]" spellCheck={false} />
          </div>
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-muted" htmlFor="net-split-mode">
              Suddividi per
            </label>
            <Select id="net-split-mode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className="h-10">
              <option value="count">Numero di subnet</option>
              <option value="hosts">Host per subnet</option>
              <option value="prefix">Nuovo prefisso</option>
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-muted" htmlFor="net-split-value">
              {mode === "count" ? "Subnet" : mode === "hosts" ? "Host" : "Prefisso /"}
            </label>
            <Input id="net-split-value" type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} className="h-10 font-mono text-[15px]" />
          </div>
        </div>
        {!error && parsed && per && result && (
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Nuovo prefisso", `/${newPrefix}`],
              ["Maschera", ipv4(maskOf(newPrefix!))],
              ["Subnet ottenute", n(result.total)],
              ["Host per subnet", n(per.usable)],
            ].map(([l, val]) => (
              <div key={l} className="rounded-lg bg-panel-2 px-3 py-2">
                <div className="text-[11px] uppercase tracking-wide text-faint">{l}</div>
                <div className="font-mono text-[15px] font-semibold">{val}</div>
              </div>
            ))}
          </div>
        )}
      </Card>
      {error ? (
        <Status ok={false}>{error}</Status>
      ) : (
        result &&
        parsed && (
          <Card title={`Subnet di ${cidr((parsed.ip & maskOf(parsed.prefix)) >>> 0, parsed.prefix)}`}>
            <ResultTable
              title={`Subnetting ${cidr((parsed.ip & maskOf(parsed.prefix)) >>> 0, parsed.prefix)} in /${newPrefix}`}
              note={`${n(result.total)} subnet /${newPrefix} (maschera ${ipv4(maskOf(newPrefix!))}), ${n(per!.usable)} host ciascuna.`}
              head={["#", "Rete", "Primo host", "Ultimo host", "Broadcast", "Host"]}
              more={result.total > result.subnets.length ? `Mostrate le prime ${n(result.subnets.length)} di ${n(result.total)} subnet` : undefined}
              rows={result.subnets.map((s, i) => {
                const x = subnetInfo(s.network, s.prefix);
                return [i + 1, cidr(s.network, s.prefix), ipv4(x.firstHost), ipv4(x.lastHost), x.prefix >= 31 ? "—" : ipv4(x.broadcast), x.usable];
              })}
            />
          </Card>
        )
      )}
    </div>
  );
}

// ------------------------------------------------------------------ VLSM

function Vlsm() {
  const [input, setInput] = useLocal("vlsm", "192.168.1.0/24");
  const [reqs, setReqs] = useLocal<VlsmRequest[]>("vlsm-reqs", [
    { name: "Server", hosts: 100 },
    { name: "Uffici", hosts: 50 },
    { name: "Wi-Fi ospiti", hosts: 20 },
    { name: "Link WAN", hosts: 2 },
  ]);
  const parsed = parseCidr(input);
  const result = parsed ? vlsm(parsed.ip, parsed.prefix, reqs) : null;
  const total = parsed ? blockSize(parsed.prefix) : 0;
  const upd = (i: number, patch: Partial<VlsmRequest>) => setReqs(reqs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <div className="grid gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
      <Card title="Requisiti">
        <label className="mb-1.5 block text-[12.5px] font-medium text-muted" htmlFor="net-vlsm">
          Spazio di indirizzi disponibile
        </label>
        <Input id="net-vlsm" value={input} onChange={(e) => setInput(e.target.value)} className="mb-4 h-10 font-mono text-[15px]" spellCheck={false} />
        <div className="mb-1 grid grid-cols-[minmax(0,1fr)_96px_28px] gap-2 text-[11px] font-semibold uppercase tracking-wide text-faint">
          <span>Nome</span>
          <span>Host</span>
          <span />
        </div>
        {reqs.map((r, i) => (
          <div key={i} className="mb-1.5 grid grid-cols-[minmax(0,1fr)_96px_28px] gap-2">
            <Input value={r.name} onChange={(e) => upd(i, { name: e.target.value })} aria-label={`Nome subnet ${i + 1}`} placeholder={`Subnet ${i + 1}`} />
            <Input type="number" min={1} value={r.hosts || ""} onChange={(e) => upd(i, { hosts: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} aria-label={`Host subnet ${i + 1}`} className="font-mono" />
            <button type="button" aria-label={`Rimuovi subnet ${i + 1}`} onClick={() => setReqs(reqs.filter((_, j) => j !== i))} className="flex h-8 w-7 items-center justify-center rounded text-faint hover:bg-hover hover:text-red-600">
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        <Button size="sm" className="mt-1" onClick={() => setReqs([...reqs, { name: "", hosts: 10 }])}>
          <Plus size={13} /> Aggiungi subnet
        </Button>
        <div className="mt-3 text-[11.5px] leading-relaxed text-faint">Le subnet vengono assegnate dalla più grande alla più piccola, ciascuna allineata al proprio blocco. 2 host = /31 punto-punto.</div>
      </Card>
      <div className="flex flex-col gap-4">
        {!parsed ? (
          <Status ok={false}>Rete non valida</Status>
        ) : (
          result && (
            <>
              <div className="card p-4">
                <div className="mb-2 flex items-center justify-between text-[12.5px]">
                  <span className="text-muted">
                    Usati <b className="font-mono text-text">{n(result.used)}</b> di <span className="font-mono">{n(total)}</span> indirizzi
                  </span>
                  <span className="font-mono font-semibold">{total ? Math.round((result.used / total) * 100) : 0}%</span>
                </div>
                <div className="flex h-3 overflow-hidden rounded-full bg-panel-2">
                  {result.allocations.map((a, i) => (
                    <div key={i} title={`${a.name || "Subnet"} ${cidr(a.network, a.prefix)}`} className="h-full border-r border-panel" style={{ width: `${(blockSize(a.prefix) / total) * 100}%`, background: `hsl(${(i * 67) % 360} 70% 55%)` }} />
                  ))}
                </div>
              </div>
              {result.failed.length > 0 && <Status ok={false}>Non c'è spazio per: {result.failed.map((f) => `${f.name || "subnet"} (${f.hosts} host)`).join(", ")}</Status>}
              {result.failed.length === 0 && result.allocations.length > 0 && <Status ok>Tutte le subnet entrano in {cidr((parsed.ip & maskOf(parsed.prefix)) >>> 0, parsed.prefix)}</Status>}
              <Card title="Piano di indirizzamento">
                <ResultTable
                  title={`Piano VLSM ${cidr((parsed.ip & maskOf(parsed.prefix)) >>> 0, parsed.prefix)}`}
                  head={["Nome", "Host richiesti", "Host disponibili", "Rete", "Maschera", "Primo host", "Ultimo host", "Broadcast"]}
                  rows={result.allocations.map((a) => {
                    const x = subnetInfo(a.network, a.prefix);
                    return [a.name || "—", a.hosts, a.usable, cidr(a.network, a.prefix), ipv4(x.mask), ipv4(x.firstHost), ipv4(x.lastHost), x.prefix >= 31 ? "—" : ipv4(x.broadcast)];
                  })}
                />
              </Card>
              {result.free.length > 0 && (
                <Card title="Spazio libero rimanente">
                  <div className="flex flex-wrap gap-1.5">
                    {result.free.map((f) => (
                      <span key={f.network} className="rounded-md bg-panel-2 px-2 py-1 font-mono text-[12.5px]">
                        {cidr(f.network, f.prefix)}
                      </span>
                    ))}
                  </div>
                </Card>
              )}
            </>
          )
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ aggregazione e intervalli

function Aggregation() {
  const [text, setText] = useLocal("aggr", "10.1.0.0/24\n10.1.1.0/24\n10.1.2.0/24\n10.1.3.0/24\n10.1.5.0/24");
  const [from, setFrom] = useLocal("range-from", "192.168.0.10");
  const [to, setTo] = useLocal("range-to", "192.168.0.100");
  const { nets, errors } = parseNetList(text);
  const exact = aggregate(nets);
  const sum = summarize(nets);
  const extra = sum ? blockSize(sum.prefix) - exact.reduce((s, x) => s + blockSize(x.prefix), 0) : 0;
  const a = parseIPv4(from);
  const b = parseIPv4(to);
  const range: Subnet[] = a !== null && b !== null && a <= b ? rangeToCidrs(a, b) : [];
  const list = (xs: Subnet[]) => xs.map((x) => cidr(x.network, x.prefix)).join("\n");

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Card title="Aggregazione di route (supernetting)">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} className="font-mono text-[13px]" aria-label="Reti da aggregare" placeholder="Una rete per riga, es. 10.0.0.0/24" spellCheck={false} />
        {errors.length > 0 && <div className="mt-2 text-[12px] text-red-600">Non valide (serve il prefisso): {errors.join(", ")}</div>}
        {nets.length > 0 && (
          <div className="mt-4 flex flex-col gap-4">
            <div>
              <div className="mb-1 flex items-center gap-2">
                <span className="flex-1 text-[12.5px] font-semibold">Aggregazione esatta</span>
                <Button size="sm" variant="ghost" onClick={() => copy(list(exact), "Route copiate")}>
                  <ClipboardCopy size={13} /> Copia
                </Button>
              </div>
              <div className="text-[11.5px] text-faint">Copre esattamente le stesse reti con il minor numero di prefissi.</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {exact.map((x) => (
                  <span key={x.network} className="rounded-md bg-accent-soft px-2 py-1 font-mono text-[13px] text-accent">
                    {cidr(x.network, x.prefix)}
                  </span>
                ))}
              </div>
            </div>
            {sum && (
              <div>
                <div className="mb-1 flex items-center gap-2">
                  <span className="flex-1 text-[12.5px] font-semibold">Route riassuntiva unica</span>
                  <Button size="sm" variant="ghost" onClick={() => copy(cidr(sum.network, sum.prefix), "Route copiata")}>
                    <ClipboardCopy size={13} /> Copia
                  </Button>
                </div>
                <div className="font-mono text-[15px] font-semibold">
                  {cidr(sum.network, sum.prefix)} <span className="font-sans text-[12px] font-normal text-muted">maschera {ipv4(maskOf(sum.prefix))} · wildcard {ipv4(wildcardOf(sum.prefix))}</span>
                </div>
                {extra > 0 ? (
                  <div className="mt-2">
                    <Warn>Include anche {n(extra)} indirizzi che non fanno parte delle reti elencate: attenzione a non attirare traffico verso reti che non hai.</Warn>
                  </div>
                ) : (
                  <div className="mt-2">
                    <Status ok>Nessuno spazio in più: la route coincide con le reti elencate.</Status>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Card>
      <Card title="Da intervallo di indirizzi a CIDR">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-muted" htmlFor="range-from">
              Da
            </label>
            <Input id="range-from" value={from} onChange={(e) => setFrom(e.target.value)} className="font-mono" spellCheck={false} />
          </div>
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-muted" htmlFor="range-to">
              A
            </label>
            <Input id="range-to" value={to} onChange={(e) => setTo(e.target.value)} className="font-mono" spellCheck={false} />
          </div>
        </div>
        {a === null || b === null ? (
          <div className="mt-3 text-[12px] text-red-600">Indirizzi non validi</div>
        ) : a > b ? (
          <div className="mt-3 text-[12px] text-red-600">L'indirizzo iniziale è dopo quello finale</div>
        ) : (
          <div className="mt-4">
            <div className="mb-1 flex items-center gap-2">
              <span className="flex-1 text-[12.5px] text-muted">
                {n(b - a + 1)} indirizzi in {range.length} {range.length === 1 ? "blocco" : "blocchi"}
              </span>
              <Button size="sm" variant="ghost" onClick={() => copy(list(range), "Blocchi copiati")}>
                <ClipboardCopy size={13} /> Copia
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {range.map((x) => (
                <span key={x.network} className="rounded-md bg-panel-2 px-2 py-1 font-mono text-[13px]">
                  {cidr(x.network, x.prefix)}
                </span>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ IPv6

function Ipv6() {
  const [input, setInput] = useLocal("v6", "2001:db8:abcd:12::1/48");
  const [newPrefix, setNewPrefix] = useLocal("v6-split", "56");
  const [mac, setMac] = useLocal("v6-mac", "00:1A:2B:3C:4D:5E");
  const parsed = parseCidr6(input);
  const info = parsed ? subnet6Info(parsed.ip, parsed.prefix) : null;
  const np = Number(newPrefix);
  const split = info && Number.isInteger(np) && np >= info.prefix && np <= 128 ? split6(info.network, info.prefix, np, 256) : null;
  const iface = eui64(mac);
  const slaac = info && iface && info.prefix <= 64 ? parseIPv6(`${expandIPv6(info.network).split(":").slice(0, 4).join(":")}:${iface}`) : null;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex flex-col gap-5">
        <Card>
          <label className="mb-1.5 block text-[12.5px] font-medium text-muted" htmlFor="net-v6">
            Indirizzo IPv6 e prefisso
          </label>
          <Input id="net-v6" value={input} onChange={(e) => setInput(e.target.value)} className="h-11 font-mono text-[15px]" spellCheck={false} placeholder="es. 2001:db8::1/64" />
          <div className="mt-1.5 text-[11.5px] text-faint">Senza prefisso si usa /64.</div>
        </Card>
        {!info ? (
          <Status ok={false}>Indirizzo IPv6 non valido</Status>
        ) : (
          <Card title={<span className="font-mono">{`${compressIPv6(info.network)}/${info.prefix}`}</span>}>
            <Row label="Indirizzo (compresso)" value={compressIPv6(info.ip)} />
            <Row label="Indirizzo (esteso)" value={expandIPv6(info.ip)} />
            <Row label="Rete" value={`${compressIPv6(info.network)}/${info.prefix}`} />
            <Row label="Primo indirizzo" value={compressIPv6(info.network)} />
            <Row label="Ultimo indirizzo" value={compressIPv6(info.last)} />
            <Row label="Indirizzi" value={formatBig(info.total)} hint={info.prefix < 64 ? undefined : info.prefix === 64 ? "una /64, la dimensione standard di una LAN" : undefined} />
            <Row label="Reti /64 contenute" value={info.slash64 ? formatBig(info.slash64) : "— (più piccola di una /64)"} />
            <Row label="Tipo" value={info.kind} mono={false} />
            <Row label="Zona inversa (PTR)" value={reversePtr6(info.ip)} />
          </Card>
        )}
        {info && (
          <Card
            title="Suddividi"
            actions={
              <span className="flex items-center gap-1.5 text-[12.5px] text-muted">
                in /
                <Input type="number" min={info.prefix} max={128} value={newPrefix} onChange={(e) => setNewPrefix(e.target.value)} className="h-7 w-16 font-mono" aria-label="Nuovo prefisso IPv6" />
              </span>
            }
          >
            {!split ? (
              <div className="text-[12.5px] text-red-600">Il nuovo prefisso deve essere tra /{info.prefix} e /128</div>
            ) : (
              <ResultTable
                title={`Subnetting ${compressIPv6(info.network)}/${info.prefix} in /${np}`}
                head={["#", "Rete", "Ultimo indirizzo"]}
                more={split.total > BigInt(split.subnets.length) ? `Mostrate le prime ${split.subnets.length} di ${formatBig(split.total)} subnet /${np}` : `${formatBig(split.total)} subnet /${np}`}
                rows={split.subnets.map((s, i) => [i + 1, `${compressIPv6(s)}/${np}`, compressIPv6(s + (1n << BigInt(128 - np)) - 1n)])}
              />
            )}
          </Card>
        )}
      </div>
      <div className="flex flex-col gap-5">
        <Card title="EUI-64 da indirizzo MAC">
          <Input value={mac} onChange={(e) => setMac(e.target.value)} className="font-mono" spellCheck={false} aria-label="Indirizzo MAC" placeholder="00:1a:2b:3c:4d:5e" />
          {iface ? (
            <div className="mt-3">
              <Row label="ID interfaccia" value={iface} />
              {slaac && <Row label="Indirizzo SLAAC" value={compressIPv6(slaac)} />}
              <Row label="Link-local" value={compressIPv6(parseIPv6(`fe80::${iface}`)!)} />
            </div>
          ) : (
            <div className="mt-2 text-[12px] text-red-600">MAC non valido</div>
          )}
        </Card>
        <Card title="Prefissi comuni">
          {[
            ["/32", "assegnazione tipica a un ISP/LIR"],
            ["/48", "un sito o un'organizzazione"],
            ["/56", "un cliente residenziale"],
            ["/64", "una LAN (SLAAC)"],
            ["/127", "link punto-punto (RFC 6164)"],
            ["/128", "un singolo indirizzo (loopback)"],
          ].map(([p, d]) => (
            <div key={p} className="flex gap-3 border-b border-line/60 py-1.5 text-[12.5px] last:border-0">
              <span className="w-12 font-mono font-semibold">{p}</span>
              <span className="text-muted">{d}</span>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ tabella prefissi

function PrefixTable() {
  const [hl, setHl] = useState<number | null>(null);
  return (
    <Card title="Tabella dei prefissi IPv4">
      <div className="overflow-auto rounded-lg border border-line">
        <table className="w-full border-collapse text-[12.5px]">
          <thead className="sticky top-0 bg-panel-2">
            <tr>
              {["Prefisso", "Maschera", "Wildcard", "Indirizzi", "Host utilizzabili", "Subnet in una /24", "Classe di riferimento"].map((h) => (
                <th key={h} className="whitespace-nowrap border-b border-line px-3 py-2 text-left font-semibold text-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 33 }, (_, p) => 32 - p).map((p) => {
              const x = subnetInfo(0, p);
              return (
                <tr key={p} onClick={() => setHl(p)} className={clsx("cursor-default", hl === p ? "bg-accent-soft" : "hover:bg-hover", [8, 16, 24].includes(p) && "font-semibold")}>
                  <td className="border-b border-line/50 px-3 py-1.5 font-mono">/{p}</td>
                  <td className="border-b border-line/50 px-3 py-1.5 font-mono">{ipv4(x.mask)}</td>
                  <td className="border-b border-line/50 px-3 py-1.5 font-mono">{ipv4(x.wildcard)}</td>
                  <td className="border-b border-line/50 px-3 py-1.5 font-mono">{n(x.total)}</td>
                  <td className="border-b border-line/50 px-3 py-1.5 font-mono">{n(x.usable)}</td>
                  <td className="border-b border-line/50 px-3 py-1.5 font-mono">{p >= 24 ? n(2 ** (p - 24)) : "—"}</td>
                  <td className="border-b border-line/50 px-3 py-1.5">{p === 8 ? "A" : p === 16 ? "B" : p === 24 ? "C" : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ pagina

export function NetworkPage({ openDevice }: { openDevice?: string }) {
  const [tab, setTab] = useLocal<Tab>("tab", "calc");
  // aperto dalla ricerca: va all'inventario con il dispositivo
  useEffect(() => {
    if (openDevice) setTab("inventory");
  }, [openDevice]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="h-full overflow-y-auto">
      <div className="px-10 pb-5 pt-9">
        <h1 className="text-[28px] font-bold tracking-tight">Rete</h1>
        <div className="mt-1 text-[13.5px] text-muted">Calcolatore di subnet, subnetting, VLSM, aggregazione di route, IPv6 e inventario dei dispositivi. Tutto offline.</div>
        <div role="tablist" aria-label="Strumenti di rete" className="mt-5 flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={clsx("h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors", tab === t.id ? "border border-accent/40 bg-accent-soft text-accent" : "border border-line bg-panel text-muted hover:text-text")}
            >
              {t.id === tab && <Check size={12} className="-ml-0.5 mr-1 inline" />}
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="px-10 pb-12">
        {tab === "calc" && <Calculator />}
        {tab === "split" && <Splitter />}
        {tab === "vlsm" && <Vlsm />}
        {tab === "aggr" && <Aggregation />}
        {tab === "v6" && <Ipv6 />}
        {tab === "table" && <PrefixTable />}
        {tab === "inventory" && <DeviceInventory openId={openDevice} />}
        {tab === "ipam" && <IpamView />}
      </div>
    </div>
  );
}

import clsx from "clsx";
import { AlertTriangle, Archive, Bell, Briefcase, CheckCircle2, Cloud, Download, FolderOpen, HardDrive, Keyboard, Palette, Plus, RefreshCw, RotateCcw, Settings as SettingsIcon, Tags, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PageHeader } from "../components/Shell";
import { Button, Card, Field, IconButton, Input, Select, Toggle } from "../components/ui";
import { WEEKDAYS_SHORT } from "../core/dates";
import { newId } from "../core/ids";
import { CATEGORY_COLORS } from "../core/model";
import type { Settings } from "../core/types";
import { asHubError, backend, type BackupInfo, type StorageStatus } from "../lib/backend";
import { useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";

function Section({ icon, title, children, description }: { icon: ReactNode; title: string; children: ReactNode; description?: string }) {
  return (
    <Card className="p-5">
      <div className="mb-1 flex items-center gap-2 text-[14px] font-semibold">
        <span className="text-accent">{icon}</span>
        {title}
      </div>
      {description && <p className="mb-3 text-[12.5px] text-muted">{description}</p>}
      <div className={clsx(!description && "mt-3")}>{children}</div>
    </Card>
  );
}

function fmtSize(b: number) {
  return b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
}

function StorageSection() {
  const info = useHub((s) => s.info);
  const issues = useHub((s) => s.issues);
  const openDir = useHub((s) => s.openDir);
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const check = useCallback(async () => {
    try {
      setStatus(await backend().storageStatus());
    } catch (e) {
      toast("error", asHubError(e).message);
    }
  }, []);
  useEffect(() => {
    check();
  }, [check]);
  return (
    <Section icon={<HardDrive size={16} />} title="Cartella dei dati" description="Tutti i dati sono file JSON in questa cartella. Se si trova dentro OneDrive, li sincronizza il client ufficiale di OneDrive.">
      <div className="mb-3 flex items-center gap-2 rounded-lg bg-panel-2 px-3 py-2 font-mono text-[12px]">
        <span className="selectable flex-1 truncate">{info?.dataDir}</span>
      </div>
      {status && (
        <div className="mb-3 grid grid-cols-2 gap-2 text-[12.5px] md:grid-cols-4">
          <StatusItem ok={status.writable} label={status.writable ? "Scrivibile" : "Non scrivibile"} />
          <StatusItem ok={status.isOneDrive} neutral={!status.isOneDrive} label={status.isOneDrive ? "Dentro OneDrive" : "Fuori da OneDrive (solo locale)"} />
          {status.isOneDrive && <StatusItem ok={status.onlineOnly === 0} label={status.onlineOnly === 0 ? "Tutti i file disponibili offline" : `${status.onlineOnly} file solo online`} />}
          {status.isOneDrive && <StatusItem ok={status.pinned} neutral={!status.pinned} label={status.pinned ? "Sempre su questo dispositivo" : "Disponibilità non fissata"} />}
          <StatusItem ok={status.conflictCopies === 0} label={status.conflictCopies === 0 ? "Nessuna copia in conflitto" : `${status.conflictCopies} copie in conflitto`} />
          <div className="flex items-center gap-1.5 text-muted">{status.totalFiles} file</div>
        </div>
      )}
      {status?.isOneDrive && (status.onlineOnly > 0 || !status.pinned) && (
        <div className="mb-3 flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[12.5px] text-warn">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span className="flex-1">Con «File su richiesta» alcuni file potrebbero non essere disponibili senza connessione. Imposta la cartella come sempre disponibile su questo PC.</span>
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await backend().pinOffline();
                toast("success", "Cartella impostata come sempre disponibile su questo dispositivo");
                await check();
              } catch (e) {
                toast("error", asHubError(e).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Cloud size={13} /> Mantieni sempre su questo dispositivo
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => backend().openDataFolder().catch((e) => toast("error", asHubError(e).message))} disabled={!backend().isDesktop}>
          <FolderOpen size={14} /> Apri in Esplora file
        </Button>
        <Button
          onClick={async () => {
            const p = await backend().pickFolder();
            if (p && p !== info?.dataDir && (await openDir(p))) {
              toast("success", "Cartella dati cambiata");
              check();
            }
          }}
        >
          <HardDrive size={14} /> Cambia cartella…
        </Button>
        <Button variant="ghost" onClick={check}>
          <RefreshCw size={14} /> Verifica
        </Button>
      </div>
      {issues.length > 0 && (
        <div className="mt-4 rounded-lg border border-warn/40 p-3">
          <div className="mb-1 flex items-center gap-1.5 text-[12.5px] font-semibold text-warn">
            <AlertTriangle size={14} /> File da controllare ({issues.length})
          </div>
          <p className="mb-2 text-[12px] text-muted">Questi file non sono stati caricati. Le copie in conflitto create da OneDrive contengono una versione alternativa di un elemento: aprile, confronta e cancella quella che non serve.</p>
          {issues.map((i) => (
            <div key={i.file} className="flex items-center gap-2 py-0.5 text-[12px]">
              <span className="selectable font-mono">{i.file}</span>
              <span className="text-faint">— {i.message}</span>
            </div>
          ))}
          <Button size="sm" className="mt-2" onClick={() => backend().openDataFolder(issues[0].file.split("/")[0]).catch(() => {})}>
            Apri la cartella
          </Button>
        </div>
      )}
    </Section>
  );
}

function StatusItem({ ok, label, neutral }: { ok: boolean; label: string; neutral?: boolean }) {
  return (
    <div className={clsx("flex items-center gap-1.5", neutral ? "text-muted" : ok ? "text-ok" : "text-warn")}>
      {ok || neutral ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
      {label}
    </div>
  );
}

function BackupSection() {
  const [list, setList] = useState<BackupInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const confirm = useUi((s) => s.confirm);
  const load = useCallback(async () => {
    try {
      setList(await backend().listBackups());
    } catch (e) {
      toast("error", asHubError(e).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return (
    <Section icon={<Archive size={16} />} title="Backup e ripristino" description="Un backup zip completo viene creato automaticamente ogni giorno nella cartella backups; vengono conservati gli ultimi 30.">
      <div className="mb-3 flex gap-2">
        <Button
          variant="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const n = await backend().backupNow("manuale");
              toast("success", `Backup creato: ${n}`);
              load();
            } catch (e) {
              toast("error", asHubError(e).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Archive size={14} /> Crea backup adesso
        </Button>
      </div>
      <div className="max-h-64 overflow-y-auto rounded-lg border border-line">
        {list.length === 0 && <div className="p-4 text-center text-[12.5px] text-faint">Nessun backup ancora.</div>}
        {list.map((b) => (
          <div key={b.name} className="flex items-center gap-3 border-b border-line px-3 py-2 text-[12.5px] last:border-0">
            <span className="flex-1 truncate font-mono">{b.name}</span>
            <span className="text-faint">{fmtSize(b.size)}</span>
            <span className="w-32 text-muted">{new Date(b.createdMs).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}</span>
            {backend().isDesktop && (
              <IconButton title="Esporta in un'altra posizione" onClick={() => backend().exportBackup(b.name).then((ok) => ok && toast("success", "Backup esportato")).catch((e) => toast("error", asHubError(e).message))}>
                <Download size={14} />
              </IconButton>
            )}
            <Button
              size="sm"
              onClick={async () => {
                const ok = await confirm({
                  title: "Ripristinare questo backup?",
                  message: `I dati attuali verranno sostituiti con quelli di ${b.name}. Prima del ripristino viene creato automaticamente un backup dello stato attuale.`,
                  confirmLabel: "Ripristina",
                  danger: true,
                });
                if (!ok) return;
                try {
                  const safety = await backend().restoreBackup(b.name);
                  await useHub.getState().reload();
                  toast("success", `Ripristino completato. Stato precedente salvato in ${safety}`);
                  load();
                } catch (e) {
                  toast("error", asHubError(e).message);
                }
              }}
            >
              <RotateCcw size={13} /> Ripristina
            </Button>
          </div>
        ))}
      </div>
    </Section>
  );
}

function NotificationsSection() {
  const s = useHub((x) => x.settings);
  const update = useHub((x) => x.updateSettings);
  const n = s.notifications;
  const set = (p: Partial<Settings["notifications"]>) => update({ notifications: { ...n, ...p } });
  const [overdue, setOverdue] = useState(n.overdueTimes.join(", "));
  return (
    <Section icon={<Bell size={16} />} title="Notifiche" description="Notifiche native di Windows. Funzionano finché l'app è aperta, anche solo nella tray.">
      <Toggle label="Notifiche attive" checked={n.enabled} onChange={(enabled) => set({ enabled })} />
      <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Field label="Preavviso scadenze con orario">
          <Select value={n.dueOffsetMin} onChange={(e) => set({ dueOffsetMin: Number(e.target.value) })}>
            {[0, 5, 10, 15, 30, 60, 120].map((m) => (
              <option key={m} value={m}>
                {m === 0 ? "All'orario" : `${m} minuti prima`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Avviso scadenze senza orario alle">
          <Input type="time" value={n.dueDayTime} onChange={(e) => e.target.value && set({ dueDayTime: e.target.value })} />
        </Field>
        <Field label="Richiamo attività in ritardo" hint="Orari separati da virgola">
          <Input
            value={overdue}
            onChange={(e) => setOverdue(e.target.value)}
            onBlur={() => {
              const times = overdue
                .split(",")
                .map((t) => t.trim())
                .filter((t) => /^\d{2}:\d{2}$/.test(t));
              set({ overdueTimes: times });
              setOverdue(times.join(", "));
            }}
          />
        </Field>
        <Field label="Ore di silenzio dalle">
          <Input type="time" value={n.quietStart} onChange={(e) => e.target.value && set({ quietStart: e.target.value })} />
        </Field>
        <Field label="alle">
          <Input type="time" value={n.quietEnd} onChange={(e) => e.target.value && set({ quietEnd: e.target.value })} />
        </Field>
        <Field label="Morning Briefing alle">
          <Input type="time" value={n.briefingTime} onChange={(e) => e.target.value && set({ briefingTime: e.target.value })} />
        </Field>
      </div>
      <div className="mt-2">
        <Toggle label="Morning Briefing (notifica e riepilogo alla prima apertura del giorno)" checked={n.briefingEnabled} onChange={(briefingEnabled) => set({ briefingEnabled })} />
        <Toggle label="Riepilogo settimanale il lunedì" checked={n.weeklySummary} onChange={(weeklySummary) => set({ weeklySummary })} />
      </div>
      <Button size="sm" className="mt-2" onClick={() => backend().notify("Personal Hub", "Le notifiche funzionano correttamente.").catch((e) => toast("error", asHubError(e).message))}>
        Invia una notifica di prova
      </Button>
    </Section>
  );
}

function WorkSection() {
  const s = useHub((x) => x.settings);
  const update = useHub((x) => x.updateSettings);
  return (
    <Section icon={<Briefcase size={16} />} title="Lavoro e pianificazione" description="Usati per il Focus di oggi, il rilevamento dei sovraccarichi e i suggerimenti di data.">
      <div className="mb-3 flex gap-1">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const on = s.workDays.includes(d);
          return (
            <button key={d} type="button" onClick={() => update({ workDays: on ? s.workDays.filter((x) => x !== d) : [...s.workDays, d] })} className={clsx("h-8 w-12 rounded-md text-[12px] font-medium uppercase", on ? "bg-accent text-white" : "bg-panel-2 text-muted")}>
              {WEEKDAYS_SHORT[d]}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Inizio giornata">
          <Input type="time" value={s.workStart} onChange={(e) => e.target.value && update({ workStart: e.target.value })} />
        </Field>
        <Field label="Fine giornata">
          <Input type="time" value={s.workEnd} onChange={(e) => e.target.value && update({ workEnd: e.target.value })} />
        </Field>
        <Field label="Ore pianificabili al giorno" hint="Tempo realistico per le attività">
          <Input type="number" min={1} max={16} step={0.5} value={s.dailyCapacityMin / 60} onChange={(e) => update({ dailyCapacityMin: Math.round(Math.max(0.5, Number(e.target.value) || 1) * 60) })} />
        </Field>
        <Field label="Attività «ferme» dopo (giorni)">
          <Input type="number" min={3} max={90} value={s.staleDays} onChange={(e) => update({ staleDays: Math.max(3, Number(e.target.value) || 14) })} />
        </Field>
      </div>
    </Section>
  );
}

function CategoriesSection() {
  const s = useHub((x) => x.settings);
  const update = useHub((x) => x.updateSettings);
  const [name, setName] = useState("");
  return (
    <Section icon={<Tags size={16} />} title="Categorie">
      <div className="flex flex-col gap-1.5">
        {s.categories.map((c) => (
          <div key={c.id} className="flex items-center gap-2">
            <div className="flex gap-1">
              {CATEGORY_COLORS.map((col) => (
                <button key={col} type="button" title={col} onClick={() => update({ categories: s.categories.map((x) => (x.id === c.id ? { ...x, color: col } : x)) })} className={clsx("h-4 w-4 rounded-full", c.color === col && "ring-2 ring-offset-1 ring-offset-panel")} style={{ background: col, ["--tw-ring-color" as string]: col }} />
              ))}
            </div>
            <Input defaultValue={c.name} className="h-7 max-w-xs" onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && update({ categories: s.categories.map((x) => (x.id === c.id ? { ...x, name: e.target.value.trim() } : x)) })} />
            <IconButton title="Rimuovi categoria" onClick={() => update({ categories: s.categories.filter((x) => x.id !== c.id) })}>
              <X size={14} />
            </IconButton>
          </div>
        ))}
        <div className="mt-1 flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nuova categoria" className="h-7 max-w-xs" onKeyDown={(e) => e.key === "Enter" && name.trim() && (update({ categories: [...s.categories, { id: newId().slice(-8).toLowerCase(), name: name.trim(), color: CATEGORY_COLORS[s.categories.length % CATEGORY_COLORS.length] }] }), setName(""))} />
          <Button
            size="sm"
            disabled={!name.trim()}
            onClick={() => {
              update({ categories: [...s.categories, { id: newId().slice(-8).toLowerCase(), name: name.trim(), color: CATEGORY_COLORS[s.categories.length % CATEGORY_COLORS.length] }] });
              setName("");
            }}
          >
            <Plus size={13} /> Aggiungi
          </Button>
        </div>
      </div>
    </Section>
  );
}

function SystemSection() {
  const s = useHub((x) => x.settings);
  const info = useHub((x) => x.info);
  const update = useHub((x) => x.updateSettings);
  const [shortcut, setShortcut] = useState(s.shortcut);
  const [autostart, setAutostart] = useState<boolean | null>(null);
  useEffect(() => {
    backend().getAutostart().then(setAutostart).catch(() => setAutostart(false));
  }, []);
  return (
    <Section icon={<SettingsIcon size={16} />} title="Sistema">
      <div className="flex flex-col gap-3">
        <Toggle
          label="Avvia con Windows (nascosta nella tray)"
          checked={!!autostart}
          disabled={autostart === null || !backend().isDesktop}
          onChange={async (v) => {
            try {
              await backend().setAutostart(v);
              setAutostart(v);
            } catch (e) {
              toast("error", asHubError(e).message);
            }
          }}
        />
        <Field label="Scorciatoia globale per la cattura rapida" hint="Formato: Ctrl+Alt+Space, Ctrl+Shift+N, Alt+Q…">
          <div className="flex max-w-md gap-2">
            <Input value={shortcut} onChange={(e) => setShortcut(e.target.value)} />
            <Button
              disabled={shortcut === s.shortcut || !shortcut.trim()}
              onClick={async () => {
                try {
                  await backend().setShortcut(shortcut.trim());
                  await update({ shortcut: shortcut.trim() });
                  toast("success", "Scorciatoia aggiornata");
                } catch (e) {
                  toast("error", asHubError(e).message);
                  setShortcut(s.shortcut);
                }
              }}
            >
              <Keyboard size={14} /> Applica
            </Button>
          </div>
        </Field>
        <div className="text-[12px] text-faint">
          Personal Hub {info?.version} · PC {info?.host}
        </div>
      </div>
    </Section>
  );
}

export function SettingsPage() {
  const theme = useHub((s) => s.settings.theme);
  const update = useHub((s) => s.updateSettings);
  return (
    <div className="h-full overflow-y-auto">
      <PageHeader title="Impostazioni" icon={<SettingsIcon size={22} />} />
      <div className="flex max-w-4xl flex-col gap-4 px-8 pb-10">
        <StorageSection />
        <BackupSection />
        <NotificationsSection />
        <WorkSection />
        <CategoriesSection />
        <Section icon={<Palette size={16} />} title="Aspetto">
          <div className="flex gap-2">
            {(["system", "light", "dark"] as const).map((t) => (
              <Button key={t} variant={theme === t ? "primary" : "secondary"} onClick={() => update({ theme: t })}>
                {{ system: "Come Windows", light: "Chiaro", dark: "Scuro" }[t]}
              </Button>
            ))}
          </div>
        </Section>
        <SystemSection />
        <Card className="p-5">
          <div className="mb-1 flex items-center gap-2 text-[14px] font-semibold text-danger">
            <Trash2 size={16} /> Esci dall'app
          </div>
          <p className="mb-3 text-[12.5px] text-muted">Chiudere la finestra nasconde l'app nella tray, dove continua a inviare promemoria. Per chiuderla del tutto:</p>
          <Button variant="danger" onClick={() => backend().quit()} disabled={!backend().isDesktop}>
            Chiudi Personal Hub
          </Button>
        </Card>
      </div>
    </div>
  );
}

import clsx from "clsx";
import { AlertTriangle, Archive, EthernetPort, Bell, CheckCircle2, Cloud, Download, FolderOpen, HardDrive, Keyboard, Palette, RefreshCw, RotateCcw, Settings as SettingsIcon, ShieldCheck, Trash2, GraduationCap, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PageHeader } from "../components/Shell";
import { SequenceEditor } from "../components/KeySequence";
import { Button, Card, Field, IconButton, Input, Select, Toggle } from "../components/ui";
import type { Settings } from "../core/types";
import { asHubError, backend, type BackupInfo, type StorageStatus } from "../lib/backend";
import { useHub } from "../store/hub";
import { SecuritySettings } from "./Vault";
import { DeviceKindsSettings } from "../components/DeviceKindsSettings";
import { toast, useUi } from "../store/ui";
import { autoUpdateEnabled, setAutoUpdate, useUpdater } from "../lib/updater";

function Section({ icon, title, children, description }: { icon: ReactNode; title: string; children: ReactNode; description?: string }) {
  return (
    <Card className="card p-6">
      <div className="mb-1 flex items-center gap-2 text-[14.5px] font-semibold">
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
    <Section icon={<HardDrive size={16} />} title="Cartella dei dati" description="Tutti i dati sono file in questa cartella (uno per attività, appunto e diagramma). Se si trova dentro OneDrive, li sincronizza il client ufficiale di OneDrive.">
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
        <Field label="Ore di silenzio dalle">
          <Input type="time" value={n.quietStart} onChange={(e) => e.target.value && set({ quietStart: e.target.value })} />
        </Field>
        <Field label="alle">
          <Input type="time" value={n.quietEnd} onChange={(e) => e.target.value && set({ quietEnd: e.target.value })} />
        </Field>
      </div>
      <Button size="sm" className="mt-2" onClick={() => backend().notify("Personal Hub", "Le notifiche funzionano correttamente.").catch((e) => toast("error", asHubError(e).message))}>
        Invia una notifica di prova
      </Button>
    </Section>
  );
}

function UpdatesSection() {
  const { phase, current, update, error, lastCheck, check, install } = useUpdater();
  const [auto, setAuto] = useState(autoUpdateEnabled());
  const desktop = backend().isDesktop;
  const status =
    phase === "checking"
      ? "Controllo in corso…"
      : phase === "available" && update
        ? `È disponibile la versione ${update.version}`
        : phase === "none"
          ? "Hai già l'ultima versione"
          : phase === "downloading" || phase === "installing"
            ? "Aggiornamento in corso…"
            : phase === "error"
              ? error
              : !desktop
                ? "Gli aggiornamenti automatici funzionano nell'app installata"
                : lastCheck
                  ? `Ultimo controllo: ${new Date(lastCheck).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}`
                  : "Le nuove versioni pubblicate su GitHub vengono installate con un clic";
  return (
    <Section icon={<Sparkles size={16} />} title="Aggiornamenti">
      <div className="flex items-center gap-3" aria-label="Aggiornamenti">
        <div className="min-w-0 flex-1">
          <div className={clsx("text-[12.5px]", phase === "error" ? "text-danger" : "text-muted")}>
            {current ? `Versione installata ${current} · ` : ""}
            {status}
          </div>
        </div>
        {phase === "available" ? (
          <Button variant="primary" onClick={() => void install()}>
            <Download size={14} /> Aggiorna e riavvia
          </Button>
        ) : (
          <Button disabled={!desktop || phase === "checking" || phase === "downloading" || phase === "installing"} onClick={() => void check(true)}>
            <RefreshCw size={14} className={phase === "checking" ? "animate-spin" : undefined} /> Controlla ora
          </Button>
        )}
      </div>
      <div className="mt-3 border-t border-line pt-2">
        <Toggle checked={auto} onChange={(v) => (setAuto(v), setAutoUpdate(v))} label="Controlla automaticamente all'avvio" />
        <div className="text-[12px] text-muted">Ti avvisa con un riquadro in basso: l'installazione parte solo quando lo decidi tu.</div>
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
        <Field label="Sequenza di tasti" hint="Salvata solo su questo PC.">
          <SequenceEditor />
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
  const userName = useHub((s) => s.settings.userName);
  const update = useHub((s) => s.updateSettings);
  return (
    <div className="h-full overflow-y-auto">
      <PageHeader title="Impostazioni" icon={<SettingsIcon size={22} />} />
      <div className="flex max-w-4xl flex-col gap-4 px-10 pb-12">
        <Section icon={<ShieldCheck size={16} />} title="Sicurezza e cifratura">
          <SecuritySettings />
        </Section>
        <StorageSection />
        <BackupSection />
        <NotificationsSection />
        <Section icon={<Palette size={16} />} title="Aspetto">
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Il tuo nome (per il saluto)">
              <Input defaultValue={userName ?? ""} onBlur={(e) => update({ userName: e.target.value.trim() })} className="w-56" />
            </Field>
            <div className="flex gap-2">
            {(["system", "light", "dark"] as const).map((t) => (
              <Button key={t} variant={theme === t ? "primary" : "secondary"} onClick={() => update({ theme: t })}>
                {{ system: "Come Windows", light: "Chiaro", dark: "Scuro" }[t]}
              </Button>
            ))}
            </div>
          </div>
        </Section>
        <Section icon={<EthernetPort size={16} />} title="Categorie dei dispositivi" description="Le categorie dell'inventario dispositivi: rinominale, cambia icona e ordine, aggiungine di nuove. Eliminandone una, i suoi dispositivi passano a un'altra categoria.">
          <DeviceKindsSettings />
        </Section>
        <SystemSection />
        <UpdatesSection />
        <Card className="flex items-center gap-4 p-5" aria-label="Informazioni">
          <div className="grad flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white">
            <CheckCircle2 size={22} strokeWidth={2.4} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-semibold">Personal Hub</div>
            <div className="text-[12.5px] text-muted">
              Sviluppata da <span className="font-semibold text-text">Serra Nicola</span> · © {new Date().getFullYear()}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button onClick={() => useUi.getState().setShortcuts(true)}>
              <Keyboard size={14} /> Scorciatoie
            </Button>
            <Button onClick={() => useUi.getState().setTour(true)}>
              <GraduationCap size={14} /> Rivedi il tutorial
            </Button>
          </div>
        </Card>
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

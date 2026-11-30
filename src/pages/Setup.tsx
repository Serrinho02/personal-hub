import { AlertTriangle, CheckCircle2, Cloud, FolderOpen, Lock } from "lucide-react";
import { useState } from "react";
import { Button, Card, Input } from "../components/ui";
import { backend } from "../lib/backend";
import { loadDemoData } from "../lib/demo";
import { useHub } from "../store/hub";

export function SetupScreen() {
  const info = useHub((s) => s.info);
  const error = useHub((s) => s.error);
  const openDir = useHub((s) => s.openDir);
  const [path, setPath] = useState(info?.suggestedDir ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <div className="app-bg flex h-full items-center justify-center p-8">
      <Card className="anim-fade w-[600px] p-8">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-white">
          <CheckCircle2 size={22} />
        </div>
        <h1 className="text-[22px] font-semibold">Benvenuto in Personal Hub</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          Scegli dove salvare i tuoi dati. Tutto viene scritto come file JSON leggibili in una cartella di questo PC: nessun server, nessun account, funziona anche offline.
        </p>
        {info?.oneDriveDetected && (
          <div className="mt-4 flex gap-2 rounded-lg bg-accent-soft px-3 py-2.5 text-[12.5px]">
            <Cloud size={16} className="mt-0.5 shrink-0 text-accent" />
            <span>OneDrive è presente su questo PC: ti proponiamo una cartella al suo interno, così il client ufficiale di OneDrive terrà una copia sincronizzata dei tuoi dati.</span>
          </div>
        )}
        <div className="mt-5 flex gap-2">
          <Input value={path} onChange={(e) => setPath(e.target.value)} className="font-mono text-[12.5px]" />
          <Button
            onClick={async () => {
              const p = await backend().pickFolder();
              if (p) setPath(p.endsWith("PersonalHub") ? p : `${p}${p.includes("/") ? "/" : "\\"}PersonalHub`);
            }}
          >
            <FolderOpen size={14} /> Sfoglia…
          </Button>
        </div>
        {error && <div className="mt-2 text-[12.5px] text-danger">{error}</div>}
        <Button
          variant="primary"
          className="mt-5 h-10 w-full text-[14px]"
          disabled={!path.trim() || busy}
          onClick={async () => {
            setBusy(true);
            await openDir(path.trim());
            setBusy(false);
          }}
        >
          Usa questa cartella
        </Button>
        <p className="mt-3 text-[11.5px] text-faint">Se la cartella contiene già dati di Personal Hub (ad esempio da un altro PC tramite OneDrive), verranno caricati.</p>
        {!backend().isDesktop && (
          <Button
            className="mt-3 w-full"
            onClick={async () => {
              loadDemoData();
              await openDir("C:\\Users\\Nicola\\OneDrive\\PersonalHub");
            }}
          >
            Anteprima: parti con dati di esempio
          </Button>
        )}
      </Card>
    </div>
  );
}

export function LockedScreen() {
  const lock = useHub((s) => s.lockedBy);
  const pending = useHub((s) => s.pendingDir);
  const openDir = useHub((s) => s.openDir);
  const minutes = lock ? Math.max(0, Math.round((Date.now() - lock.heartbeat) / 60000)) : 0;
  return (
    <div className="app-bg flex h-full items-center justify-center p-8">
      <Card className="anim-fade w-[560px] p-8">
        <Lock size={26} className="mb-3 text-warn" />
        <h1 className="text-[20px] font-semibold">Cartella aperta su un altro PC</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          Personal Hub risulta aperto su <b className="text-text">{lock?.host}</b> (ultimo segnale {minutes === 0 ? "meno di un minuto fa" : `${minutes} minuti fa`}). Usare la stessa cartella su due PC nello stesso momento può creare conflitti di sincronizzazione in OneDrive.
        </p>
        <div className="mt-4 flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2.5 text-[12.5px] text-warn">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          Chiudi l'app sull'altro PC, poi riprova. Se l'altro PC è spento, il blocco scade da solo dopo 2 minuti.
        </div>
        <div className="mt-5 flex gap-2">
          <Button variant="primary" onClick={() => pending && openDir(pending)}>
            Riprova
          </Button>
          <Button onClick={() => pending && openDir(pending, true)}>Apri comunque</Button>
          <Button variant="ghost" onClick={() => useHub.setState({ status: "setup" })}>
            Scegli un'altra cartella
          </Button>
        </div>
      </Card>
    </div>
  );
}

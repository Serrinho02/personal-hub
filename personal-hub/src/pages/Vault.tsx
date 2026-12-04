import clsx from "clsx";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { Button, Field, Input, Modal } from "../components/ui";
import { asHubError, backend } from "../lib/backend";
import { useHub } from "../store/hub";
import { toast } from "../store/ui";

function PasswordInput({
  value,
  onChange,
  placeholder,
  autoFocus,
  onEnter,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  onEnter?: () => void;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        type={show ? "text" : "password"}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onEnter?.()}
        placeholder={placeholder}
        className="h-10 pr-10"
        autoComplete="off"
        spellCheck={false}
      />
      <button
        type="button"
        tabIndex={-1}
        onClick={() => setShow(!show)}
        title={show ? "Nascondi" : "Mostra"}
        className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-text"
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

/** Indicazione semplice della robustezza (lunghezza e varietà di caratteri). */
function strength(p: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (p.length < 8)
    return { score: 0, label: "Troppo corta (almeno 8 caratteri)" };
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((r) =>
    r.test(p),
  ).length;
  const s =
    p.length >= 16 || (p.length >= 12 && kinds >= 3)
      ? 3
      : p.length >= 10 && kinds >= 2
        ? 2
        : 1;
  return { score: s as 1 | 2 | 3, label: ["", "Debole", "Buona", "Ottima"][s] };
}

function Strength({ password }: { password: string }) {
  if (!password) return null;
  const s = strength(password);
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <div className="flex flex-1 gap-1">
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className="h-1 flex-1 rounded-full"
            style={{
              background:
                s.score >= i
                  ? ["", "var(--danger)", "var(--warn)", "var(--ok)"][s.score]
                  : "var(--line)",
            }}
          />
        ))}
      </div>
      <span className="text-[11px] text-muted">{s.label}</span>
    </div>
  );
}

function RememberToggle({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const supported = useHub((s) => s.vault?.rememberSupported ?? false);
  if (!supported) return null;
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-[12.5px] leading-snug">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
      />
      <span>
        <span className="font-medium">Ricorda su questo PC</span>
        <span className="block text-muted">
          La chiave resta nel Gestore credenziali di Windows, legata al tuo
          utente: l'app si sblocca da sola qui, ma non sugli altri PC.
        </span>
      </span>
    </label>
  );
}

export function UnlockScreen() {
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recovering, setRecovering] = useState(false);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const unlock = async () => {
    if (!password || busy) return;
    setBusy(true);
    setError("");
    try {
      await backend().vaultUnlock(password, remember);
      await useHub.getState().reload();
    } catch (e) {
      setError(asHubError(e).message);
      setPassword("");
    } finally {
      setBusy(false);
    }
  };
  const recover = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await backend().vaultRecover(code, newPassword);
      toast("success", "Nuova password impostata");
      await useHub.getState().reload();
    } catch (e) {
      setError(asHubError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="app-bg flex h-full items-center justify-center p-6">
      <div className="card w-full max-w-[400px] p-8">
        <div className="grad mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-[0_12px_28px_-10px_var(--accent)]">
          <Lock size={24} />
        </div>
        <h1 className="mt-5 text-center text-[21px] font-bold tracking-tight">
          {recovering ? "Recupera l'accesso" : "Personal Hub è bloccato"}
        </h1>
        <p className="mt-1 text-center text-[13px] text-muted">
          {recovering
            ? "Inserisci il codice di recupero che hai salvato e scegli una nuova password."
            : "I tuoi dati sono cifrati. Inserisci la password per aprirli."}
        </p>
        <div className="mt-6 flex flex-col gap-3">
          {!recovering ? (
            <>
              <PasswordInput
                autoFocus
                value={password}
                onChange={setPassword}
                placeholder="Password"
                onEnter={unlock}
              />
              <RememberToggle value={remember} onChange={setRemember} />
              {error && (
                <div className="text-[12.5px] font-medium text-danger">
                  {error}
                </div>
              )}
              <Button
                variant="primary"
                onClick={unlock}
                disabled={!password || busy}
                className="grad h-10 border-0 text-[14px]"
              >
                {busy ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <KeyRound size={16} />
                )}{" "}
                Sblocca
              </Button>
              <button
                type="button"
                onClick={() => (setRecovering(true), setError(""))}
                className="text-[12.5px] text-muted hover:text-text"
              >
                Password dimenticata?
              </button>
            </>
          ) : (
            <>
              <Field label="Codice di recupero">
                <Input
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                  className="h-10 font-mono uppercase"
                  spellCheck={false}
                />
              </Field>
              <Field label="Nuova password">
                <PasswordInput
                  value={newPassword}
                  onChange={setNewPassword}
                  onEnter={recover}
                />
                <Strength password={newPassword} />
              </Field>
              {error && (
                <div className="text-[12.5px] font-medium text-danger">
                  {error}
                </div>
              )}
              <Button
                variant="primary"
                onClick={recover}
                disabled={!code.trim() || newPassword.length < 8 || busy}
                className="grad h-10 border-0"
              >
                {busy ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <ShieldCheck size={16} />
                )}{" "}
                Imposta e sblocca
              </Button>
              <button
                type="button"
                onClick={() => (setRecovering(false), setError(""))}
                className="text-[12.5px] text-muted hover:text-text"
              >
                Torna alla password
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Mostra il codice di recupero e chiede conferma di averlo salvato. */
function RecoveryCode({ code, onDone }: { code: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] leading-relaxed text-muted">
        Questo è il tuo <b className="text-text">codice di recupero</b>. Se
        dimentichi la password è l'unico modo per riaprire i dati: nessuno,
        nemmeno chi ha scritto l'app, può recuperarli senza. Conservalo fuori da
        questo PC (es. password manager o su carta).
      </p>
      <div className="flex items-center gap-2 rounded-xl border border-dashed border-accent bg-accent-soft px-4 py-3">
        <code className="selectable flex-1 text-center font-mono text-[17px] font-semibold tracking-wider">
          {code}
        </code>
        <button
          type="button"
          title="Copia"
          onClick={async () => {
            await navigator.clipboard.writeText(code).catch(() => {});
            setCopied(true);
          }}
          className="rounded-lg p-1.5 text-accent hover:bg-panel"
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </button>
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          checked={saved}
          onChange={(e) => setSaved(e.target.checked)}
          className="h-4 w-4 accent-[var(--accent)]"
        />
        Ho salvato il codice in un posto sicuro
      </label>
      <Button
        variant="primary"
        disabled={!saved}
        onClick={onDone}
        className="self-end"
      >
        Fatto
      </Button>
    </div>
  );
}

/** Attivazione della cifratura su una cartella in chiaro. */
export function EnableEncryptionDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const valid = password.length >= 8 && password === confirm;
  const enable = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const res = await backend().vaultEnable(password, remember);
      setCode(res.recoveryCode);
      await useHub.getState().refreshVault();
    } catch (e) {
      toast("error", asHubError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setPassword("");
    setConfirm("");
    setCode(null);
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={code ? () => {} : close}
      title={
        code ? "Cifratura attiva" : "Proteggi i tuoi dati con una password"
      }
      width={480}
    >
      {code ? (
        <RecoveryCode
          code={code}
          onDone={() => {
            toast("success", "Dati cifrati");
            close();
          }}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-[13px] leading-relaxed text-muted">
            Attività, appunti, diagrammi, immagini e backup vengono cifrati con
            AES-256 sul disco (e quindi anche su OneDrive). Per aprirli servirà
            la password. I file vengono convertiti subito; dura pochi secondi.
          </p>
          <Field label="Password">
            <PasswordInput autoFocus value={password} onChange={setPassword} />
            <Strength password={password} />
          </Field>
          <Field label="Ripeti la password">
            <PasswordInput
              value={confirm}
              onChange={setConfirm}
              onEnter={enable}
            />
            {confirm && confirm !== password && (
              <span className="text-[11.5px] text-danger">
                Le password non coincidono
              </span>
            )}
          </Field>
          <RememberToggle value={remember} onChange={setRemember} />
          <div className="flex justify-end gap-2">
            <Button onClick={close}>Non ora</Button>
            <Button
              variant="primary"
              disabled={!valid || busy}
              onClick={enable}
            >
              {busy ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <ShieldCheck size={15} />
              )}{" "}
              Cifra i dati
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Pannello per le impostazioni: stato, cambio password, nuovo codice, ricorda/dimentica. */
export function SecuritySettings() {
  const vault = useHub((s) => s.vault);
  const [enableOpen, setEnableOpen] = useState(false);
  const [mode, setMode] = useState<null | "password" | "remember">(null);
  const [oldP, setOldP] = useState("");
  const [newP, setNewP] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!vault) return null;
  // la finestra di attivazione resta montata anche quando lo stato diventa "cifrato",
  // altrimenti sparirebbe insieme al codice di recupero
  const enableDialog = (
    <EnableEncryptionDialog
      open={enableOpen}
      onClose={() => setEnableOpen(false)}
    />
  );
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast("error", asHubError(e).message);
    } finally {
      setBusy(false);
    }
  };
  if (!vault.encrypted)
    return (
      <>
        <div className="flex items-center gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warn-soft text-warn">
            <Lock size={18} />
          </div>
          <div className="flex-1 text-[13px]">
            <div className="font-medium">I dati sono salvati in chiaro</div>
            <div className="text-muted">
              Chiunque abbia accesso alla cartella (o a OneDrive) può leggerli.
            </div>
          </div>
          <Button variant="primary" onClick={() => setEnableOpen(true)}>
            <ShieldCheck size={15} /> Attiva la cifratura
          </Button>
        </div>
        {enableDialog}
      </>
    );
  return (
    <>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ok-soft text-ok">
            <ShieldCheck size={18} />
          </div>
          <div className="flex-1 text-[13px]">
            <div className="font-medium">
              Cifratura attiva · AES-256-GCM, chiave derivata con Argon2id
            </div>
            <div className="text-muted">
              {vault.remembered
                ? "Su questo PC si sblocca da sola (Gestore credenziali di Windows)."
                : "La password viene chiesta a ogni avvio."}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => setMode(mode === "password" ? null : "password")}
          >
            Cambia password
          </Button>
          <Button
            onClick={() =>
              run(async () => setCode(await backend().vaultNewRecovery()))
            }
            disabled={busy}
          >
            Nuovo codice di recupero
          </Button>
          {vault.rememberSupported &&
            (vault.remembered ? (
              <Button
                onClick={() =>
                  run(
                    async () => (
                      await backend().vaultForgetDevice(),
                      await useHub.getState().refreshVault(),
                      toast("success", "Al prossimo avvio servirà la password")
                    ),
                  )
                }
              >
                Non ricordare su questo PC
              </Button>
            ) : (
              <Button
                onClick={() => setMode(mode === "remember" ? null : "remember")}
              >
                Ricorda su questo PC
              </Button>
            ))}
          <Button onClick={() => useHub.getState().lockVault()}>
            <Lock size={14} /> Blocca ora
          </Button>
        </div>
        {mode && (
          <div
            className={clsx(
              "grid gap-3 rounded-xl border border-line bg-panel-2 p-4",
              mode === "password" ? "grid-cols-2" : "grid-cols-1",
            )}
          >
            <Field
              label={mode === "password" ? "Password attuale" : "Password"}
            >
              <PasswordInput autoFocus value={oldP} onChange={setOldP} />
            </Field>
            {mode === "password" && (
              <Field label="Nuova password">
                <PasswordInput value={newP} onChange={setNewP} />
                <Strength password={newP} />
              </Field>
            )}
            <div
              className={clsx(
                "flex justify-end gap-2",
                mode === "password" && "col-span-2",
              )}
            >
              <Button onClick={() => (setMode(null), setOldP(""), setNewP(""))}>
                Annulla
              </Button>
              <Button
                variant="primary"
                disabled={
                  busy || !oldP || (mode === "password" && newP.length < 8)
                }
                onClick={() =>
                  run(async () => {
                    if (mode === "password") {
                      await backend().vaultChangePassword(oldP, newP);
                      toast("success", "Password cambiata");
                    } else {
                      await backend().vaultRemember(oldP);
                      await useHub.getState().refreshVault();
                      toast("success", "Su questo PC si sbloccherà da sola");
                    }
                    setMode(null);
                    setOldP("");
                    setNewP("");
                  })
                }
              >
                Conferma
              </Button>
            </div>
          </div>
        )}
        <Modal
          open={!!code}
          onClose={() => {}}
          title="Nuovo codice di recupero"
          width={480}
        >
          {code && <RecoveryCode code={code} onDone={() => setCode(null)} />}
        </Modal>
      </div>
      {enableDialog}
    </>
  );
}

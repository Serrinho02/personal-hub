/** Connessione SSH a un dispositivo: usa la prima credenziale SSH (utente, porta) e copia la password negli appunti. */
import type { Device, DeviceCredential } from "../core/devices";
import { ipOnly } from "../core/devices";
import { asHubError, backend } from "./backend";
import { toast } from "../store/ui";

const CLEAR_AFTER = 45_000;

/** Copia un segreto e lo cancella dagli appunti dopo 45 secondi, se nel frattempo non è cambiato. */
export async function copySecret(secret: string, what = "Password") {
  try {
    await navigator.clipboard.writeText(secret);
  } catch {
    toast("error", "Impossibile copiare negli appunti");
    return false;
  }
  toast("success", `${what} copiata: verrà cancellata dagli appunti fra 45 secondi`);
  window.setTimeout(async () => {
    try {
      if ((await navigator.clipboard.readText()) === secret) await navigator.clipboard.writeText("");
    } catch {
      /* lettura negli appunti non consentita: non si tocca niente */
    }
  }, CLEAR_AFTER);
  return true;
}

export const sshCredential = (d: Device): DeviceCredential | undefined => d.credentials.find((c) => c.kind === "ssh") ?? d.credentials.find((c) => c.kind === "console");

/** Host per SSH: IP di gestione, altrimenti l'hostname. */
export const sshHost = (d: Device) => ipOnly(d.mgmtIp) || d.name.trim();

export async function connectSsh(d: Device, cred = sshCredential(d)) {
  const host = sshHost(d);
  if (!host) return toast("error", "Serve l'IP di gestione o l'hostname per aprire SSH");
  if (cred?.password) await copySecret(cred.password);
  try {
    await backend().openSsh(host, cred?.port ?? 22, cred?.username || undefined);
    if (cred?.password) toast("info", `SSH verso ${d.name || host}: incolla la password con il tasto destro quando la chiede`);
  } catch (e) {
    toast("error", asHubError(e).message);
  }
}

/** Password robusta senza caratteri ambigui (O/0, l/1…). */
export function generatePassword(length = 20): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "!#%+-=?@_"];
  const all = sets.join("");
  const rnd = new Uint32Array(length);
  crypto.getRandomValues(rnd);
  const out = Array.from(rnd, (n, i) => (i < sets.length ? sets[i][n % sets[i].length] : all[n % all.length]));
  // mescola: i primi caratteri garantiscono un simbolo per classe
  for (let i = out.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join("");
}

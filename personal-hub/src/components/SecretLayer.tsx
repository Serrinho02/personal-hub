import { lazy, Suspense, useState } from "react";
import { useSecretSequence } from "./KeepAwake";

const KeepAwakePanel = lazy(() => import("./KeepAwake").then((m) => ({ default: m.KeepAwakePanel })));

/** Nessun elemento visibile finché non si digita la sequenza segreta. */
export function SecretLayer() {
  const [open, setOpen] = useState(false);
  useSecretSequence(() => setOpen(true));
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <KeepAwakePanel onClose={() => setOpen(false)} />
    </Suspense>
  );
}

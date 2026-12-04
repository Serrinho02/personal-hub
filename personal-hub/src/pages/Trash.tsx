import { RotateCcw, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "../components/Shell";
import { Button, Card, EmptyState, IconButton } from "../components/ui";
import { formatWhen } from "../core/dates";
import { NORMALIZERS } from "../core/model";
import type { Collection } from "../core/types";
import { asHubError, backend } from "../lib/backend";
import { useHub } from "../store/hub";
import { toast, useUi } from "../store/ui";

const LABEL: Record<Collection, string> = { tasks: "Attività", projects: "Progetto", events: "Evento", notes: "Appunto", inbox: "Inbox", diagrams: "Diagramma", devices: "Dispositivo", subnets: "Sottorete" };

function titleOf(c: Collection, item: Record<string, unknown>): string {
  const v = (item.title ?? item.name ?? item.text ?? "") as string;
  return v || (c === "notes" ? String(item.body ?? "").slice(0, 60) : "(senza titolo)");
}

export function TrashPage() {
  const [items, setItems] = useState<{ collection: Collection; item: Record<string, unknown> }[] | null>(null);
  const confirm = useUi((s) => s.confirm);
  const load = useCallback(async () => {
    try {
      const list = await backend().listTrash();
      setItems(list.sort((a, b) => String(b.item.deletedAt ?? "").localeCompare(String(a.item.deletedAt ?? ""))));
    } catch (e) {
      toast("error", asHubError(e).message);
      setItems([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const restore = async (c: Collection, id: string) => {
    try {
      const item = await backend().restoreItem(c, id);
      useHub.setState((s) => ({ [c]: { ...s[c], [id]: NORMALIZERS[c](item) } }) as never);
      toast("success", "Elemento ripristinato");
      load();
    } catch (e) {
      toast("error", asHubError(e).message);
    }
  };
  return (
    <div className="h-full overflow-y-auto">
      <PageHeader
        title="Cestino"
        subtitle="Gli elementi eliminati restano qui per 30 giorni, poi vengono rimossi definitivamente."
        icon={<Trash2 size={22} />}
        actions={
          items && items.length > 0 ? (
            <Button
              variant="danger"
              onClick={async () => {
                if (!(await confirm({ title: "Svuotare il cestino?", message: `${items.length} elementi verranno eliminati definitivamente (restano solo nei backup).`, confirmLabel: "Svuota", danger: true }))) return;
                await backend().purgeTrash(undefined, undefined, 0);
                load();
              }}
            >
              Svuota cestino
            </Button>
          ) : null
        }
      />
      <div className="px-8 pb-10">
        <Card className="p-1">
          {items === null ? (
            <div className="p-6 text-center text-faint">Caricamento…</div>
          ) : items.length === 0 ? (
            <EmptyState icon={<Trash2 size={22} />} title="Il cestino è vuoto" />
          ) : (
            items.map(({ collection, item }) => (
              <div key={collection + String(item.id)} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-hover">
                <span className="w-20 text-[11.5px] text-muted">{LABEL[collection]}</span>
                <span className="flex-1 truncate text-[13.5px]">{titleOf(collection, item)}</span>
                <span className="text-[11.5px] text-faint">eliminato {item.deletedAt ? formatWhen(String(item.deletedAt).slice(0, 16)).toLowerCase() : ""}</span>
                <Button size="sm" onClick={() => restore(collection, String(item.id))}>
                  <RotateCcw size={13} /> Ripristina
                </Button>
                <IconButton
                  title="Elimina definitivamente"
                  className="hover:text-danger"
                  onClick={async () => {
                    await backend().purgeTrash(collection, String(item.id));
                    load();
                  }}
                >
                  <X size={14} />
                </IconButton>
              </div>
            ))
          )}
        </Card>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { CATEGORY_COLORS } from "../core/model";
import { PRIORITY_LABEL, PROJECT_STATUS_LABEL } from "../core/selectors";
import type { Project } from "../core/types";
import { useHub } from "../store/hub";
import { Button, Field, Input, Modal, Select, Textarea } from "./ui";

export function ProjectEditor({ project, onClose, onSaved }: { project: Project; onClose: () => void; onSaved?: (p: Project) => void }) {
  const save = useHub((s) => s.save);
  const categories = useHub((s) => s.settings.categories);
  const [d, setD] = useState(project);
  useEffect(() => setD(project), [project]);
  const set = (p: Partial<Project>) => setD({ ...d, ...p });
  return (
    <Modal
      open
      onClose={onClose}
      title={project.rev ? "Modifica progetto" : "Nuovo progetto"}
      width={560}
      footer={
        <>
          <Button onClick={onClose}>Annulla</Button>
          <Button
            variant="primary"
            disabled={!d.name.trim() || (!!d.start && !!d.end && d.end < d.start)}
            onClick={async () => {
              const saved = await save("projects", { ...d, name: d.name.trim() });
              if (saved) onSaved?.(saved);
              onClose();
            }}
          >
            Salva
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nome" className="col-span-2">
          <Input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="es. Migrazione firewall cliente" />
        </Field>
        <Field label="Descrizione" className="col-span-2">
          <Textarea rows={2} value={d.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label="Categoria">
          <Select value={d.categoryId ?? ""} onChange={(e) => set({ categoryId: e.target.value || undefined })}>
            <option value="">Nessuna</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Stato">
          <Select value={d.status} onChange={(e) => set({ status: e.target.value as Project["status"] })}>
            {Object.entries(PROJECT_STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Inizio">
          <Input type="date" value={d.start ?? ""} onChange={(e) => set({ start: e.target.value || undefined })} />
        </Field>
        <Field label="Fine prevista">
          <Input type="date" value={d.end ?? ""} onChange={(e) => set({ end: e.target.value || undefined })} />
        </Field>
        <Field label="Priorità">
          <Select value={d.priority} onChange={(e) => set({ priority: Number(e.target.value) as Project["priority"] })}>
            {PRIORITY_LABEL.map((l, i) => (
              <option key={l} value={i}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Colore">
          <div className="flex h-8 items-center gap-1.5">
            {CATEGORY_COLORS.map((c) => (
              <button key={c} type="button" title={c} onClick={() => set({ color: c })} className="h-5 w-5 rounded-full ring-offset-2 ring-offset-panel" style={{ background: c, boxShadow: d.color === c ? `0 0 0 2px var(--panel), 0 0 0 4px ${c}` : undefined }} />
            ))}
          </div>
        </Field>
        <Field label="Obiettivi" className="col-span-2">
          <Textarea rows={3} value={d.goals} onChange={(e) => set({ goals: e.target.value })} placeholder="Cosa deve essere vero quando il progetto è finito?" />
        </Field>
      </div>
    </Modal>
  );
}

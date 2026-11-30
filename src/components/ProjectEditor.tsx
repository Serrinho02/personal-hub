import { useEffect, useState } from "react";
import { CATEGORY_COLORS } from "../core/model";
import type { Project } from "../core/types";
import { useHub } from "../store/hub";
import { Button, Field, Input, Modal, Textarea } from "./ui";

export function ProjectEditor({ project, onClose, onSaved }: { project: Project; onClose: () => void; onSaved?: (p: Project) => void }) {
  const save = useHub((s) => s.save);
  const [d, setD] = useState(project);
  useEffect(() => setD(project), [project]);
  const set = (p: Partial<Project>) => setD({ ...d, ...p });
  return (
    <Modal
      open
      onClose={onClose}
      title={project.rev ? "Modifica progetto" : "Nuovo progetto"}
      width={480}
      footer={
        <>
          <Button onClick={onClose}>Annulla</Button>
          <Button
            variant="primary"
            disabled={!d.name.trim()}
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
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input
            autoFocus
            value={d.name}
            onChange={(e) => set({ name: e.target.value })}
            onKeyDown={async (e) => {
              if (e.key === "Enter" && d.name.trim()) {
                const saved = await save("projects", { ...d, name: d.name.trim() });
                if (saved) onSaved?.(saved);
                onClose();
              }
            }}
            placeholder="es. Migrazione firewall cliente"
          />
        </Field>
        <Field label="Descrizione (facoltativa)">
          <Textarea rows={2} value={d.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label="Colore">
          <div className="flex h-8 flex-wrap items-center gap-2">
            {CATEGORY_COLORS.map((c) => (
              <button key={c} type="button" title={c} aria-label={`Colore ${c}`} onClick={() => set({ color: c })} className="h-6 w-6 rounded-full" style={{ background: c, boxShadow: d.color === c ? `0 0 0 2px var(--panel), 0 0 0 4px ${c}` : undefined }} />
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  );
}

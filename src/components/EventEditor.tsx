import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { addMinutesDT, datePart, minutesBetween } from "../core/dates";
import type { HubEvent } from "../core/types";
import { list, useHub } from "../store/hub";
import { RecurrenceEditor } from "./RecurrenceEditor";
import { Button, Field, Input, Modal, Select, Textarea, Toggle } from "./ui";

const OFFSETS: [number, string][] = [
  [0, "All'inizio"],
  [5, "5 min prima"],
  [15, "15 min prima"],
  [30, "30 min prima"],
  [60, "1 ora prima"],
  [1440, "1 giorno prima"],
];

/** Modifica di un evento: lavora su una bozza e salva con "Salva". */
export function EventEditor({ event, isNew, onClose }: { event: HubEvent; isNew: boolean; onClose: () => void }) {
  const stored = event;
  const projects = useHub((s) => s.projects);
  const categories = useHub((s) => s.settings.categories);
  const save = useHub((s) => s.save);
  const remove = useHub((s) => s.remove);
  const [draft, setDraft] = useState<HubEvent | undefined>(stored);
  useEffect(() => setDraft(stored), [stored]);
  if (!draft) return null;
  const set = (p: Partial<HubEvent>) => setDraft({ ...draft, ...p });
  const date = datePart(draft.start);
  const startTime = draft.start.slice(11, 16) || "09:00";
  const endTime = draft.end.slice(11, 16) || "10:00";
  const endDate = datePart(draft.end) || date;
  const valid = draft.title.trim() && date && (draft.allDay ? endDate >= date : `${endDate}T${endTime}` > `${date}T${startTime}`);
  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? "Nuovo evento" : "Modifica evento"}
      width={560}
      footer={
        <>
          {!isNew ? (
            <Button
              variant="ghost"
              className="mr-auto text-danger"
              onClick={() => {
                remove("events", draft.id, "Evento");
                onClose();
              }}
            >
              <Trash2 size={14} /> Elimina
            </Button>
          ) : null}
          <Button onClick={onClose}>Annulla</Button>
          <Button
            variant="primary"
            disabled={!valid}
            onClick={async () => {
              await save("events", { ...draft, title: draft.title.trim() });
              onClose();
            }}
          >
            Salva
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Titolo" className="col-span-2">
          <Input autoFocus value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="es. Riunione con il cliente" />
        </Field>
        <div className="col-span-2">
          <Toggle
            label="Tutto il giorno"
            checked={draft.allDay}
            onChange={(allDay) => set(allDay ? { allDay, start: date, end: endDate } : { allDay, start: `${date}T09:00`, end: `${date}T10:00` })}
          />
        </div>
        <Field label="Data">
          <Input
            type="date"
            value={date}
            onChange={(e) => {
              const d = e.target.value;
              if (!d) return;
              if (draft.allDay) set({ start: d, end: endDate < d ? d : endDate });
              else {
                const dur = Math.max(15, minutesBetween(draft.start, draft.end));
                const start = `${d}T${startTime}`;
                set({ start, end: addMinutesDT(start, dur) });
              }
            }}
          />
        </Field>
        {draft.allDay ? (
          <Field label="Fino al">
            <Input type="date" value={endDate} min={date} onChange={(e) => e.target.value && set({ end: e.target.value })} />
          </Field>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Dalle">
              <Input
                type="time"
                value={startTime}
                onChange={(e) => {
                  const dur = Math.max(15, minutesBetween(draft.start, draft.end));
                  const start = `${date}T${e.target.value}`;
                  set({ start, end: addMinutesDT(start, dur) });
                }}
              />
            </Field>
            <Field label="Alle">
              <Input type="time" value={endTime} onChange={(e) => set({ end: `${date}T${e.target.value}` })} />
            </Field>
          </div>
        )}
        <Field label="Luogo o link">
          <Input value={draft.location} onChange={(e) => set({ location: e.target.value })} placeholder="Sala riunioni, Teams…" />
        </Field>
        <Field label="Progetto">
          <Select value={draft.projectId ?? ""} onChange={(e) => set({ projectId: e.target.value || undefined })}>
            <option value="">Nessuno</option>
            {list(projects)
              .filter((p) => p.status !== "archived")
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Categoria">
          <Select value={draft.categoryId ?? ""} onChange={(e) => set({ categoryId: e.target.value || undefined })}>
            <option value="">Nessuna</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Preavvisi">
          <div className="flex flex-wrap gap-1">
            {OFFSETS.map(([m, l]) => {
              const on = draft.reminderOffsets.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => set({ reminderOffsets: on ? draft.reminderOffsets.filter((x) => x !== m) : [...draft.reminderOffsets, m].sort((a, b) => a - b) })}
                  className={`rounded-md px-2 py-1 text-[11.5px] ${on ? "bg-accent text-white" : "bg-panel-2 text-muted hover:bg-hover"}`}
                >
                  {l}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Ripetizione" className="col-span-2">
          <RecurrenceEditor value={draft.recurrence} onChange={(recurrence) => set({ recurrence: recurrence ? { ...recurrence, mode: "fixed" } : undefined })} allowAfterDone={false} />
        </Field>
        <Field label="Note" className="col-span-2">
          <Textarea rows={3} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

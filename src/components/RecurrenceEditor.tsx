import clsx from "clsx";
import type { Recurrence } from "../core/types";
import { Input, Select } from "./ui";

const DAYS = [
  [1, "L"],
  [2, "M"],
  [3, "M"],
  [4, "G"],
  [5, "V"],
  [6, "S"],
  [0, "D"],
] as const;

export function RecurrenceEditor({ value, onChange, allowAfterDone = true }: { value?: Recurrence; onChange: (r?: Recurrence) => void; allowAfterDone?: boolean }) {
  const freq = value?.freq ?? "none";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Select
          value={freq}
          onChange={(e) => {
            const f = e.target.value;
            if (f === "none") onChange(undefined);
            else onChange({ freq: f as Recurrence["freq"], interval: value?.interval ?? 1, mode: value?.mode ?? "fixed", weekdays: f === "weekly" ? value?.weekdays : undefined });
          }}
        >
          <option value="none">Non si ripete</option>
          <option value="daily">Giornaliera</option>
          <option value="weekly">Settimanale</option>
          <option value="monthly">Mensile</option>
          <option value="yearly">Annuale</option>
        </Select>
        {value && (
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] text-muted">ogni</span>
            <Input type="number" min={1} max={99} value={value.interval} onChange={(e) => onChange({ ...value, interval: Math.max(1, parseInt(e.target.value || "1", 10)) })} className="w-14" />
          </div>
        )}
      </div>
      {value?.freq === "weekly" && (
        <div className="flex gap-1">
          {DAYS.map(([d, l], i) => {
            const on = value.weekdays?.includes(d) ?? false;
            return (
              <button
                key={i}
                type="button"
                onClick={() => {
                  const set = new Set(value.weekdays ?? []);
                  if (on) set.delete(d);
                  else set.add(d);
                  onChange({ ...value, weekdays: [...set].sort() });
                }}
                className={clsx("h-7 w-7 rounded-full text-[12px] font-medium", on ? "bg-accent text-white" : "bg-panel-2 text-muted hover:bg-hover")}
              >
                {l}
              </button>
            );
          })}
        </div>
      )}
      {value && allowAfterDone && (
        <Select value={value.mode} onChange={(e) => onChange({ ...value, mode: e.target.value as Recurrence["mode"] })}>
          <option value="fixed">A data fissa (segue il calendario)</option>
          <option value="afterDone">Dopo il completamento</option>
        </Select>
      )}
    </div>
  );
}

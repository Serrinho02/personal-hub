import { CalendarClock, Sparkles } from "lucide-react";
import { useState } from "react";
import { addDaysISO, datePart, hasTime, parseLocal, toLocalDT, todayISO, WEEKDAYS_LONG } from "../core/dates";
import { suggestDate } from "../core/insights";
import type { Task } from "../core/types";
import { useEvents, useHub, useTasks } from "../store/hub";
import { Button, IconButton, Input, Menu, MenuItem } from "./ui";

function nextMonday(today: string): string {
  const d = parseLocal(today).getDay();
  return addDaysISO(today, ((8 - d) % 7) || 7);
}

export function snoozeOptions(task: Task, now = new Date()): { label: string; hint: string; due: string }[] {
  const today = todayISO(now);
  const time = task.due && hasTime(task.due) ? task.due.slice(10) : "";
  const withTime = (d: string) => d + time;
  const opts: { label: string; hint: string; due: string }[] = [];
  const inHour = new Date(now.getTime() + 60 * 60000);
  inHour.setMinutes(Math.ceil(inHour.getMinutes() / 15) * 15, 0, 0);
  if (inHour.getHours() < 22) opts.push({ label: "Tra un'ora", hint: toLocalDT(inHour).slice(11), due: toLocalDT(inHour) });
  if (now.getHours() < 18) opts.push({ label: "Stasera", hint: "18:00", due: `${today}T18:00` });
  if (!task.due || datePart(task.due) < today) opts.push({ label: "Oggi", hint: "", due: withTime(today) });
  opts.push({ label: "Domani", hint: WEEKDAYS_LONG[parseLocal(addDaysISO(today, 1)).getDay()].slice(0, 3), due: withTime(addDaysISO(today, 1)) });
  opts.push({ label: "Lunedì prossimo", hint: nextMonday(today).slice(8) + "/" + nextMonday(today).slice(5, 7), due: withTime(nextMonday(today)) });
  opts.push({ label: "Tra una settimana", hint: "", due: withTime(addDaysISO(today, 7)) });
  return opts;
}

export function SnoozeMenu({ task, trigger }: { task: Task; trigger?: (open: () => void) => React.ReactNode }) {
  const snooze = useHub((s) => s.snoozeTask);
  const settings = useHub((s) => s.settings);
  const tasks = useTasks();
  const events = useEvents();
  const [custom, setCustom] = useState("");
  return (
    <Menu
      width={240}
      align="right"
      trigger={
        trigger ??
        ((open) => (
          <IconButton title="Rinvia" onClick={open}>
            <CalendarClock size={15} />
          </IconButton>
        ))
      }
    >
      {(close) => (
        <div>
          <div className="px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Rinvia a</div>
          {snoozeOptions(task).map((o) => (
            <MenuItem
              key={o.label}
              hint={o.hint}
              onClick={() => {
                snooze(task.id, o.due);
                close();
              }}
            >
              {o.label}
            </MenuItem>
          ))}
          <MenuItem
            icon={<Sparkles size={14} />}
            onClick={() => {
              const d = suggestDate(tasks, events, settings);
              snooze(task.id, task.due && hasTime(task.due) ? d + task.due.slice(10) : d);
              close();
            }}
          >
            Giorno più libero
          </MenuItem>
          <div className="mt-1 flex gap-1 border-t border-line p-1 pt-2">
            <Input type="date" value={custom} onChange={(e) => setCustom(e.target.value)} className="h-7" />
            <Button
              size="sm"
              variant="primary"
              disabled={!custom}
              onClick={() => {
                snooze(task.id, task.due && hasTime(task.due) ? custom + task.due.slice(10) : custom);
                close();
              }}
            >
              Ok
            </Button>
          </div>
        </div>
      )}
    </Menu>
  );
}

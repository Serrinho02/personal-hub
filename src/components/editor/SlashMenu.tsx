import clsx from "clsx";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { SlashItem } from "./extensions";

export interface SlashMenuHandle {
  onKeyDown: (e: KeyboardEvent) => boolean;
}

interface Props {
  items: SlashItem[];
  command: (item: SlashItem) => void;
}

export const SlashMenu = forwardRef<SlashMenuHandle, Props>(function SlashMenu({ items, command }, ref) {
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => setSel(0), [items]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);
  useImperativeHandle(ref, () => ({
    onKeyDown: (e) => {
      if (!items.length) return false;
      if (e.key === "ArrowDown") {
        setSel((s) => (s + 1) % items.length);
        return true;
      }
      if (e.key === "ArrowUp") {
        setSel((s) => (s - 1 + items.length) % items.length);
        return true;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        command(items[sel]);
        return true;
      }
      return false;
    },
  }));
  if (!items.length) return <div className="rounded-lg border border-line bg-panel px-3 py-2 text-[12.5px] text-muted shadow-xl">Nessun blocco</div>;
  return (
    <div ref={listRef} className="anim-fade max-h-[330px] w-[290px] overflow-y-auto rounded-lg border border-line bg-panel p-1 shadow-xl">
      <div className="px-2 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-faint">Blocchi</div>
      {items.map((it, i) => (
        <button
          key={it.title}
          data-i={i}
          type="button"
          onMouseEnter={() => setSel(i)}
          onMouseDown={(e) => {
            e.preventDefault();
            command(it);
          }}
          className={clsx("flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left", i === sel && "bg-hover")}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-panel-2 text-[12px] font-semibold text-muted">{it.icon}</span>
          <span className="min-w-0">
            <span className="block text-[13px]">{it.title}</span>
            <span className="block truncate text-[11px] text-faint">{it.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
});

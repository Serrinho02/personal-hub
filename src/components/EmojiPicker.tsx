import { useState } from "react";
import { Menu } from "./ui";

const GROUPS: { label: string; items: string[] }[] = [
  { label: "Documenti", items: ["📄", "📝", "📌", "📎", "📚", "📖", "🗂️", "📁", "📂", "🗃️", "🧾", "📋", "📊", "📈", "🗓️", "✅", "☑️", "⚠️", "❗", "❓", "💬", "🔖", "🏷️", "✏️"] },
  { label: "Lavoro e tecnica", items: ["💼", "🛠️", "🔧", "⚙️", "🔒", "🔑", "🛡️", "🧱", "🌐", "📡", "🖥️", "💻", "🖧", "🗄️", "☁️", "🧪", "🧬", "🐛", "🚀", "🎯", "📦", "🔌", "🤖", "🧠"] },
  { label: "Studio", items: ["🎓", "🏫", "📐", "🧮", "🔬", "🔭", "🧑‍💻", "🗣️", "🌍", "🇮🇹", "🇬🇧", "📜"] },
  { label: "Vita", items: ["🏠", "✈️", "🚗", "🏖️", "🍝", "☕", "🏋️", "⚽", "🎵", "🎮", "🎬", "📷", "💡", "❤️", "⭐", "🔥", "🌱", "🐷", "🎁", "💰", "🛒", "🏥", "🧘", "🎉"] },
  { label: "Colori", items: ["🔴", "🟠", "🟡", "🟢", "🔵", "🟣", "⚫", "⚪", "🟥", "🟧", "🟨", "🟩", "🟦", "🟪"] },
];

/** Primo carattere grafico (emoji completa, anche composta) di un testo. */
export function firstEmoji(text: string): string | undefined {
  const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? [...new Intl.Segmenter("it", { granularity: "grapheme" }).segment(text.trim())].map((s) => s.segment) : [...text.trim()];
  return seg.find((s) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s));
}

/** Scelta dell'icona: griglia per categorie, cerca/incolla qualsiasi emoji (Win + . apre il pannello di Windows). */
export function EmojiPicker({ value, onChange, trigger }: { value?: string; onChange: (emoji: string | undefined) => void; trigger: (open: () => void) => React.ReactNode }) {
  const [custom, setCustom] = useState("");
  return (
    <Menu width={300} trigger={trigger}>
      {(close) => (
        <div className="p-1.5" role="dialog" aria-label="Scegli emoji">
          <input
            autoFocus
            value={custom}
            onChange={(e) => {
              const em = firstEmoji(e.target.value);
              if (em) {
                onChange(em);
                setCustom("");
                close();
              } else setCustom(e.target.value);
            }}
            placeholder="Incolla un'emoji o premi Win + ."
            aria-label="Emoji personalizzata"
            className="mb-1.5 h-8 w-full rounded-md border border-line bg-panel px-2 text-[12.5px] outline-none focus:border-accent"
          />
          <div className="max-h-72 overflow-y-auto">
            {GROUPS.map((g) => (
              <div key={g.label}>
                <div className="px-1 pb-0.5 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-faint">{g.label}</div>
                <div className="grid grid-cols-8 gap-0.5">
                  {g.items.map((i) => (
                    <button key={i} type="button" title={i} className={"h-8 rounded text-[18px] hover:bg-hover " + (value === i ? "bg-accent-soft" : "")} onClick={() => (onChange(i), close())}>
                      {i}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {value && (
            <button type="button" className="mt-1 w-full rounded px-2 py-1 text-left text-[12px] text-muted hover:bg-hover" onClick={() => (onChange(undefined), close())}>
              Rimuovi icona
            </button>
          )}
        </div>
      )}
    </Menu>
  );
}

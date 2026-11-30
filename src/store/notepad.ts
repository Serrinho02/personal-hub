/** Pagina "Blocco appunti": usata dalla finestrella e dalla cattura rapida. */
import { textToDoc } from "../core/markdown";
import type { Note } from "../core/types";
import { useHub } from "./hub";

let creating: Promise<Note | null> | null = null;

export async function ensureNotepadNote(): Promise<Note | null> {
  const st = useHub.getState();
  const id = st.settings.notepadNoteId;
  if (id && st.notes[id]) return st.notes[id];
  if (!creating) {
    creating = (async () => {
      const n = await useHub.getState().addNote({ title: "Blocco appunti", icon: "📝", pinned: true });
      if (n) await useHub.getState().updateSettings({ notepadNoteId: n.id });
      return n;
    })().finally(() => (creating = null));
  }
  return creating;
}

/** Aggiunge un appunto in fondo al blocco, con l'ora. */
export async function appendToNotepad(text: string): Promise<boolean> {
  const note = await ensureNotepadNote();
  if (!note) return false;
  const fresh = useHub.getState().notes[note.id] ?? note;
  const now = new Date();
  const stamp = `${now.toLocaleDateString("it-IT", { day: "numeric", month: "short" })} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const added = textToDoc(`${stamp} — ${text.trim()}`) as { content?: unknown[] };
  const doc = (fresh.doc as { type?: string; content?: unknown[] } | undefined) ?? { type: "doc", content: [] };
  const content = [...(doc.content ?? []).filter((n) => !(n && typeof n === "object" && (n as { type?: string }).type === "paragraph" && !(n as { content?: unknown[] }).content?.length)), ...(added.content ?? [])];
  await useHub.getState().updateNote(note.id, { doc: { type: "doc", content }, body: `${fresh.body}\n${stamp} — ${text.trim()}`.trim() });
  return true;
}

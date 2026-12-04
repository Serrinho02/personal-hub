/** Albero degli appunti: pagine, cartelle e PDF, annidabili e spostabili tra progetti. */
import type { Note } from "./types";

export const isFolder = (n: Pick<Note, "kind">) => n.kind === "folder";
export const isPdfNote = (n: Pick<Note, "kind">) => n.kind === "pdf";
export const isEmailNote = (n: Pick<Note, "kind">) => n.kind === "email";
/** PDF ed email sono file: non possono contenere altri elementi. */
export const isFileNote = (n: Pick<Note, "kind">) => n.kind === "pdf" || n.kind === "email";

/** Prima le cartelle, poi gli elementi in evidenza, poi l'ordine manuale e il titolo. */
export const sortPages = (a: Note, b: Note) =>
  Number(isFolder(b)) - Number(isFolder(a)) ||
  Number(b.pinned) - Number(a.pinned) ||
  (a.order ?? 0) - (b.order ?? 0) ||
  (a.title || "~").localeCompare(b.title || "~", "it");

export function ancestors(note: Note, map: Record<string, Note>): Note[] {
  const out: Note[] = [];
  let cur = note.parentId ? map[note.parentId] : undefined;
  let guard = 0;
  while (cur && guard++ < 50) {
    out.unshift(cur);
    cur = cur.parentId ? map[cur.parentId] : undefined;
  }
  return out;
}

export function descendants(id: string, all: Note[]): Note[] {
  const kids = all.filter((n) => n.parentId === id);
  return kids.flatMap((k) => [k, ...descendants(k.id, all)]);
}

/** Si può mettere `id` dentro `targetId`? Mai dentro sé stesso, un proprio discendente o un PDF. */
export function canMoveInto(id: string, targetId: string | undefined, all: Note[]): boolean {
  if (!targetId) return true;
  if (targetId === id) return false;
  const target = all.find((n) => n.id === targetId);
  if (!target || isFileNote(target)) return false;
  return !descendants(id, all).some((d) => d.id === targetId);
}

export interface MoveDest {
  projectId?: string;
  parentId?: string;
}

/**
 * Modifiche da applicare per spostare un elemento (con tutto il suo contenuto).
 * Il progetto segue la destinazione: se si sposta dentro una cartella, vale il progetto di quella cartella.
 */
export function movePatches(id: string, dest: MoveDest, all: Note[]): { id: string; patch: Partial<Note> }[] {
  if (!canMoveInto(id, dest.parentId, all)) return [];
  const parent = dest.parentId ? all.find((n) => n.id === dest.parentId) : undefined;
  const projectId = parent ? parent.projectId : dest.projectId;
  const out: { id: string; patch: Partial<Note> }[] = [{ id, patch: { parentId: dest.parentId, projectId } }];
  for (const d of descendants(id, all)) if ((d.projectId ?? "") !== (projectId ?? "")) out.push({ id: d.id, patch: { projectId } });
  return out;
}

/** Destinazioni possibili per lo spostamento, in ordine di albero, con la profondità per il rientro. */
export function moveTargets(id: string, all: Note[], projectId: string | undefined): { note: Note; depth: number }[] {
  const out: { note: Note; depth: number }[] = [];
  const walk = (parent: string | undefined, depth: number) => {
    all
      .filter((n) => (parent ? n.parentId === parent : !n.parentId || !all.some((p) => p.id === n.parentId)) && (n.projectId ?? "") === (projectId ?? ""))
      .sort(sortPages)
      .forEach((n) => {
        if (!canMoveInto(id, n.id, all)) return;
        out.push({ note: n, depth });
        walk(n.id, depth + 1);
      });
  };
  walk(undefined, 0);
  return out;
}

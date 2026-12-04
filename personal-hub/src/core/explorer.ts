/**
 * Albero «stile Obsidian» di un progetto: sottoprogetti, appunti (con cartelle), diagrammi e attività aperte,
 * appiattito nelle sole righe visibili (per disegno, tastiera e filtro).
 */
import { isFolder, sortPages } from "./notesTree";
import type { Diagram, Note, Project, Task } from "./types";

export type ExplorerKind = "project" | "note" | "diagram" | "tasks" | "task";

export interface ExplorerRow {
  key: string;
  kind: ExplorerKind;
  id: string;
  label: string;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  /** progetto a cui appartiene l'elemento (per i progetti: sé stesso) */
  projectId: string;
  /** chiave della riga madre (assente al primo livello) */
  parentKey?: string;
  count?: number;
}

export interface ExplorerData {
  projects: Record<string, Project>;
  notes: Note[];
  diagrams: Diagram[];
  tasks: Task[];
  isOpen: (t: Task) => boolean;
}

export const rowKey = (kind: ExplorerKind, id: string) => `${kind[0]}:${id}`;

interface Item {
  kind: ExplorerKind;
  id: string;
  label: string;
  projectId: string;
  count?: number;
}

export function explorerRows(rootId: string, data: ExplorerData, expanded: Set<string> | "all", query = ""): ExplorerRow[] {
  const q = query.trim().toLocaleLowerCase("it");
  const notesById = new Map(data.notes.map((n) => [n.id, n]));
  const projs = Object.values(data.projects);
  const openTasks = data.tasks.filter((t) => t.projectId && !t.parentId && data.isOpen(t));

  const children = (it: Item): Item[] => {
    switch (it.kind) {
      case "project": {
        const pid = it.id;
        const subs = projs
          .filter((p) => p.parentId === pid && p.id !== pid && p.status !== "archived")
          .sort((a, b) => a.name.localeCompare(b.name, "it"))
          .map((p): Item => ({ kind: "project", id: p.id, label: p.name, projectId: p.id }));
        const notes = data.notes
          .filter((n) => n.projectId === pid && (!n.parentId || !notesById.has(n.parentId)))
          .sort(sortPages)
          .map((n): Item => ({ kind: "note", id: n.id, label: n.title || (isFolder(n) ? "Cartella senza nome" : "Senza titolo"), projectId: pid }));
        const diagrams = data.diagrams
          .filter((d) => d.projectId === pid)
          .sort((a, b) => (a.title || "").localeCompare(b.title || "", "it"))
          .map((d): Item => ({ kind: "diagram", id: d.id, label: d.title || "Diagramma senza titolo", projectId: pid }));
        const n = openTasks.filter((t) => t.projectId === pid).length;
        const tasks: Item[] = n ? [{ kind: "tasks", id: pid, label: "Attività", projectId: pid, count: n }] : [];
        return [...subs, ...notes, ...diagrams, ...tasks];
      }
      case "note":
        return data.notes
          .filter((n) => n.parentId === it.id)
          .sort(sortPages)
          .map((n): Item => ({ kind: "note", id: n.id, label: n.title || (isFolder(n) ? "Cartella senza nome" : "Senza titolo"), projectId: n.projectId ?? it.projectId }));
      case "tasks":
        return openTasks
          .filter((t) => t.projectId === it.id)
          .sort((a, b) => b.priority - a.priority || (a.due ?? "~").localeCompare(b.due ?? "~") || a.title.localeCompare(b.title, "it"))
          .map((t): Item => ({ kind: "task", id: t.id, label: t.title || "Senza titolo", projectId: it.id }));
      default:
        return [];
    }
  };

  const out: ExplorerRow[] = [];
  const guard = new Set<string>();
  // con il filtro: tiene solo i rami che contengono una corrispondenza, tutti aperti
  const walk = (it: Item, depth: number, parentKey: string | undefined, sink: ExplorerRow[]): boolean => {
    const key = rowKey(it.kind, it.id);
    if (guard.has(key)) return false;
    guard.add(key);
    const kids = children(it);
    const self = !q || it.label.toLocaleLowerCase("it").includes(q);
    const isOpenRow = q || expanded === "all" ? true : expanded.has(key);
    const row: ExplorerRow = { key, kind: it.kind, id: it.id, label: it.label, depth, hasChildren: kids.length > 0, expanded: kids.length > 0 && isOpenRow, projectId: it.projectId, parentKey, count: it.count };
    const sub: ExplorerRow[] = [];
    let any = false;
    if (q || isOpenRow) for (const k of kids) any = walk(k, depth + 1, key, sub) || any;
    guard.delete(key);
    if (q && !self && !any) return false;
    sink.push(row);
    if (row.expanded) sink.push(...sub);
    return true;
  };
  const root = data.projects[rootId];
  if (!root) return out;
  for (const k of children({ kind: "project", id: rootId, label: root.name, projectId: rootId })) walk(k, 0, undefined, out);
  return out;
}

/** Chiavi di tutti i nodi che hanno figli (per «espandi tutto»). */
export function allBranchKeys(rootId: string, data: ExplorerData): string[] {
  return explorerRows(rootId, data, "all").filter((r) => r.hasChildren).map((r) => r.key);
}

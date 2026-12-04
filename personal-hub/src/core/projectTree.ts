/** Progetti e sottoprogetti: albero, percorsi e discendenti. */
import type { Project } from "./types";

type Map = Record<string, Project>;

/** Padre effettivo: ignora padri mancanti o eliminati. */
export const parentOf = (p: Project, map: Map) => (p.parentId && map[p.parentId] && p.parentId !== p.id ? map[p.parentId] : undefined);

export function ancestors(p: Project, map: Map): Project[] {
  const out: Project[] = [];
  let cur = parentOf(p, map);
  let guard = 0;
  while (cur && guard++ < 50 && !out.includes(cur)) {
    out.unshift(cur);
    cur = parentOf(cur, map);
  }
  return out;
}

/** «Cliente / Sede Milano / Firewall» */
export const projectPath = (p: Project, map: Map, sep = " / ") => [...ancestors(p, map), p].map((x) => x.name).join(sep);

export function descendantIds(id: string, map: Map): string[] {
  const out: string[] = [];
  const walk = (pid: string, depth: number) => {
    if (depth > 50) return;
    for (const c of Object.values(map)) if (c.parentId === pid && c.id !== pid && !out.includes(c.id)) (out.push(c.id), walk(c.id, depth + 1));
  };
  walk(id, 0);
  return out;
}

/** Il progetto e tutti i suoi sottoprogetti. */
export const withDescendants = (id: string, map: Map) => [id, ...descendantIds(id, map)];

export const canSetParent = (id: string, parentId: string | undefined, map: Map) => !parentId || (parentId !== id && !descendantIds(id, map).includes(parentId));

/** Albero in ordine di visita con la profondità; `include` filtra senza perdere i padri dei progetti inclusi. */
export function projectTree(map: Map, include: (p: Project) => boolean = () => true): { project: Project; depth: number; hasChildren: boolean }[] {
  const all = Object.values(map);
  const keep = new Set<string>();
  for (const p of all) if (include(p)) [p, ...ancestors(p, map)].forEach((x) => keep.add(x.id));
  const kids = (pid: string | undefined) =>
    all
      .filter((p) => keep.has(p.id) && (pid ? parentOf(p, map)?.id === pid : !parentOf(p, map)))
      .sort((a, b) => a.name.localeCompare(b.name, "it"));
  const out: { project: Project; depth: number; hasChildren: boolean }[] = [];
  const walk = (pid: string | undefined, depth: number) => {
    for (const p of kids(pid)) {
      const children = kids(p.id);
      out.push({ project: p, depth, hasChildren: children.length > 0 });
      if (depth < 50) walk(p.id, depth + 1);
    }
  };
  walk(undefined, 0);
  return out;
}

/** Ids selezionati più i loro sottoprogetti ("" = senza progetto resta com'è). */
export function expandSelection(ids: string[], map: Map): string[] {
  const out = new Set<string>();
  for (const id of ids) (id ? withDescendants(id, map) : [""]).forEach((x) => out.add(x));
  return [...out];
}

/** Voci per un menu a tendina: «Cliente», «   ↳ Sede Milano», … */
export function projectOptions(map: Map, include: (p: Project) => boolean = () => true): { id: string; label: string }[] {
  return projectTree(map, include).map((t) => ({ id: t.project.id, label: "   ".repeat(t.depth) + (t.depth ? "↳ " : "") + t.project.name }));
}

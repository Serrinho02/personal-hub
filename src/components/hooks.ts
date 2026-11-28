import { useEffect, useMemo, useState } from "react";
import type { ParseContext } from "../core/parser";
import { list, useHub } from "../store/hub";

/** Contesto per il parser: progetti, categorie e persone già usate. */
export function useParseContext(): Omit<ParseContext, "today"> {
  const projects = useHub((s) => s.projects);
  const tasks = useHub((s) => s.tasks);
  const categories = useHub((s) => s.settings.categories);
  return useMemo(() => {
    const people = new Set<string>();
    for (const t of list(tasks)) {
      t.people.forEach((p) => people.add(p));
      if (t.waiting?.who) people.add(t.waiting.who);
    }
    return {
      projects: list(projects)
        .filter((p) => p.status !== "archived")
        .map((p) => ({ id: p.id, name: p.name, categoryId: p.categoryId })),
      categories: categories.map((c) => ({ id: c.id, name: c.name })),
      people: [...people].filter((p) => p.length >= 3),
    };
  }, [projects, tasks, categories]);
}

/** Ora corrente aggiornata ogni `ms` (per ritardi e conti alla rovescia). */
export function useNow(ms = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function useCategory(id?: string) {
  const categories = useHub((s) => s.settings.categories);
  return id ? categories.find((c) => c.id === id) : undefined;
}

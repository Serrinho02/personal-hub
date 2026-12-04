import type { Diagram, HubEvent, InboxItem, Note, Project, Task } from "./types";
import type { Device } from "./devices";

export type SearchKind = "task" | "project" | "note" | "event" | "inbox" | "diagram" | "device";

export interface SearchResult {
  kind: SearchKind;
  id: string;
  title: string;
  subtitle: string;
  score: number;
  done?: boolean;
}

const normCache = new Map<string, string>();
export function norm(s: string): string {
  // i testi lunghi (PDF, allegati) si normalizzano una volta sola
  if (s.length > 2000) {
    const hit = normCache.get(s);
    if (hit !== undefined) return hit;
  }
  const out = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  if (s.length > 2000) {
    if (normCache.size > 400) normCache.delete(normCache.keys().next().value!);
    normCache.set(s, out);
  }
  return out;
}

function scoreText(fields: { text: string; weight: number }[], terms: string[]): number {
  let total = 0;
  for (const term of terms) {
    let best = 0;
    for (const f of fields) {
      const t = norm(f.text);
      const i = t.indexOf(term);
      if (i >= 0) best = Math.max(best, f.weight * (i === 0 || t[i - 1] === " " ? 2 : 1));
    }
    if (best === 0) return 0;
    total += best;
  }
  return total;
}

export function searchAll(
  query: string,
  data: { tasks: Task[]; projects: Project[]; notes: Note[]; events: HubEvent[]; inbox: InboxItem[]; diagrams?: Diagram[]; devices?: Device[] },
  limit = 40,
): SearchResult[] {
  const terms = norm(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const projectName = new Map(data.projects.map((p) => [p.id, p.name]));
  const out: SearchResult[] = [];
  for (const t of data.tasks) {
    const s = scoreText(
      [
        { text: t.title, weight: 5 },
        { text: t.notes, weight: 1 },
        { text: t.tags.join(" "), weight: 3 },
        { text: t.people.join(" "), weight: 3 },
        { text: t.checklist.map((c) => c.text).join(" "), weight: 1 },
        { text: projectName.get(t.projectId ?? "") ?? "", weight: 2 },
        { text: t.waiting?.who ?? "", weight: 2 },
      ],
      terms,
    );
    const done = t.status === "done" || t.status === "cancelled";
    if (s) out.push({ kind: "task", id: t.id, title: t.title, subtitle: projectName.get(t.projectId ?? "") ?? "Attività", score: s - (done ? 2 : 0), done });
  }
  for (const p of data.projects) {
    const s = scoreText([{ text: p.name, weight: 6 }, { text: p.description, weight: 1 }, { text: p.goals, weight: 1 }, { text: p.notes, weight: 1 }, { text: p.tags.join(" "), weight: 3 }], terms);
    if (s) out.push({ kind: "project", id: p.id, title: p.name, subtitle: "Progetto", score: s + 1 });
  }
  for (const n of data.notes) {
    const s = scoreText([{ text: n.title, weight: 5 }, { text: n.body, weight: 1 }, { text: n.tags.join(" "), weight: 3 }, { text: n.fulltext ?? "", weight: 1 }], terms);
    const kind = n.kind === "pdf" ? "PDF" : n.kind === "email" ? "Email" : n.kind === "folder" ? "Cartella" : "Nota";
    if (s) out.push({ kind: "note", id: n.id, title: n.title || n.body.slice(0, 60), subtitle: kind, score: s });
  }
  for (const d of data.devices ?? []) {
    const s = scoreText([{ text: d.name, weight: 6 }, { text: d.mgmtIp, weight: 5 }, { text: d.serial, weight: 4 }, { text: `${d.vendor} ${d.model}`, weight: 2 }, { text: `${d.interfaces.map((i) => `${i.ip} ${i.name} ${i.peer}`).join(" ")} ${d.location} ${d.role} ${d.vlans} ${d.notes}`, weight: 1 }], terms);
    if (s) out.push({ kind: "device", id: d.id, title: d.name || d.mgmtIp, subtitle: ["Dispositivo", d.mgmtIp, d.model].filter(Boolean).join(" · "), score: s - (d.status === "retired" ? 2 : 0) });
  }
  for (const e of data.events) {
    const s = scoreText([{ text: e.title, weight: 5 }, { text: e.location, weight: 2 }, { text: e.notes, weight: 1 }], terms);
    if (s) out.push({ kind: "event", id: e.id, title: e.title, subtitle: `Evento · ${e.start.slice(0, 10)}`, score: s });
  }
  for (const i of data.inbox) {
    const s = scoreText([{ text: i.text, weight: 4 }], terms);
    if (s) out.push({ kind: "inbox", id: i.id, title: i.text, subtitle: "Inbox", score: s });
  }
  for (const d of data.diagrams ?? []) {
    const s = scoreText([{ text: d.title, weight: 5 }, { text: d.description, weight: 1 }, { text: d.tags.join(" "), weight: 3 }, { text: diagramLabels(d.xml) + " " + sceneLabels(d.scene), weight: 1 }], terms);
    if (s) out.push({ kind: "diagram", id: d.id, title: d.title, subtitle: "Diagramma", score: s });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Testo delle etichette di un diagramma draw.io (per la ricerca). */
export function diagramLabels(xml: string): string {
  const out: string[] = [];
  const re = /\bvalue="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const v = m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/<[^>]+>/g, " ").trim();
    if (v) out.push(v);
  }
  return out.join(" ");
}

/** Testi contenuti in una scena Excalidraw o dell'editor su misura. */
export function sceneLabels(scene: unknown): string {
  if (!scene || typeof scene !== "object") return "";
  const out: string[] = [];
  const s = scene as { elements?: { text?: string }[]; nodes?: { data?: { label?: string; sub?: string } }[]; edges?: { data?: { label?: string } }[] };
  for (const e of s.elements ?? []) if (e.text) out.push(e.text);
  for (const n of s.nodes ?? []) out.push(n.data?.label ?? "", n.data?.sub ?? "");
  for (const e of s.edges ?? []) out.push(e.data?.label ?? "");
  return out.join(" ");
}

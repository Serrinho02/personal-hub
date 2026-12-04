import { describe, expect, it } from "vitest";
import { backlinksOf, buildGraph, linksOf } from "./links";
import type { Note } from "./types";

const link = (id: string) => ({ type: "noteLink", attrs: { id, title: "x" } });
const N = (id: string, targets: string[], updatedAt = "1") => ({ id, title: id, kind: "note", updatedAt, doc: { type: "doc", content: [{ type: "paragraph", content: targets.map(link) }] } }) as unknown as Note;

describe("collegamenti", () => {
  it("estrae i link senza duplicati né sé stessa", () => {
    expect(linksOf(N("a", ["b", "c", "b", "a"]))).toEqual(["b", "c"]);
  });
  it("si aggiorna quando cambia la pagina", () => {
    expect(linksOf(N("z", ["b"], "1"))).toEqual(["b"]);
    expect(linksOf(N("z", ["c"], "2"))).toEqual(["c"]);
  });
  it("collegamenti in entrata", () => {
    const all = [N("a", ["b"]), N("b", []), N("c", ["b", "a"])];
    expect(backlinksOf("b", all).map((n) => n.id)).toEqual(["a", "c"]);
  });
  it("grafo: archi unici, pagine isolate opzionali, posizioni finite", () => {
    const all = [N("a", ["b"]), N("b", ["a"]), N("c", []), N("d", ["zzz"])];
    const g = buildGraph(all, false);
    expect(g.edges).toHaveLength(1);
    expect(g.nodes.map((n) => n.id).sort()).toEqual(["a", "b"]);
    expect(buildGraph(all, true).nodes).toHaveLength(4);
    expect(g.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);
  });
});

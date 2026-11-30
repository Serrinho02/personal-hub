import { describe, expect, it } from "vitest";
import { canMoveInto, movePatches, moveTargets } from "./notesTree";
import type { Note } from "./types";

const n = (id: string, extra: Partial<Note> = {}): Note =>
  ({ id, title: id, body: "", kind: "note", tags: [], pinned: false, taskIds: [], createdAt: "", updatedAt: "", rev: 1, ...extra }) as Note;

const all = [n("A", { kind: "folder", projectId: "p1" }), n("B", { parentId: "A", projectId: "p1" }), n("C", { parentId: "B", projectId: "p1" }), n("D", { kind: "pdf", projectId: "p1" }), n("E", { kind: "folder", projectId: "p2" })];

describe("albero degli appunti", () => {
  it("impedisce cicli e spostamenti dentro un PDF", () => {
    expect(canMoveInto("A", "C", all)).toBe(false);
    expect(canMoveInto("A", "A", all)).toBe(false);
    expect(canMoveInto("B", "D", all)).toBe(false);
    expect(canMoveInto("C", "A", all)).toBe(true);
  });
  it("sposta anche il contenuto in un altro progetto", () => {
    const p = movePatches("A", { parentId: "E" }, all);
    expect(p).toEqual([
      { id: "A", patch: { parentId: "E", projectId: "p2" } },
      { id: "B", patch: { projectId: "p2" } },
      { id: "C", patch: { projectId: "p2" } },
    ]);
    expect(movePatches("B", { projectId: undefined }, all)[0]).toEqual({ id: "B", patch: { parentId: undefined, projectId: undefined } });
  });
  it("elenca le destinazioni escludendo sé stessi e i discendenti", () => {
    expect(moveTargets("B", all, "p1").map((t) => t.note.id)).toEqual(["A"]);
    expect(moveTargets("C", all, "p1").map((t) => [t.note.id, t.depth])).toEqual([["A", 0], ["B", 1]]);
  });
});

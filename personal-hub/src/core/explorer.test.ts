import { describe, expect, it } from "vitest";
import { allBranchKeys, explorerRows } from "./explorer";
import type { Diagram, Note, Project, Task } from "./types";

const P = (id: string, parentId?: string) => ({ id, name: id.toUpperCase(), parentId, status: "active" }) as Project;
const N = (id: string, projectId: string, parentId?: string, kind = "note") => ({ id, title: id, projectId, parentId, kind, pinned: false }) as unknown as Note;
const data = {
  projects: { a: P("a"), b: P("b", "a"), c: P("c", "b") },
  notes: [N("cartella", "a", undefined, "folder"), N("dentro", "a", "cartella"), N("nota-b", "b"), N("nota-c", "c")],
  diagrams: [{ id: "d1", title: "Rete", projectId: "a" } as Diagram],
  tasks: [{ id: "t1", title: "Fare", projectId: "b", priority: 2, status: "open" } as unknown as Task, { id: "t2", title: "Fatta", projectId: "b", priority: 1, status: "done" } as unknown as Task],
  isOpen: (t: Task) => (t as unknown as { status: string }).status === "open",
};

describe("explorer", () => {
  it("primo livello: sottoprogetti, appunti, diagrammi", () => {
    expect(explorerRows("a", data, new Set()).map((r) => r.key)).toEqual(["p:b", "n:cartella", "d:d1"]);
  });
  it("rami aperti e attività aperte del sottoprogetto", () => {
    const rows = explorerRows("a", data, new Set(["p:b", "t:b", "n:cartella"]));
    expect(rows.map((r) => `${r.depth}${r.key}`)).toEqual(["0p:b", "1p:c", "1n:nota-b", "1t:b", "2t:t1", "0n:cartella", "1n:dentro", "0d:d1"]);
    expect(rows.find((r) => r.key === "t:b")?.count).toBe(1);
  });
  it("filtro: mostra solo i rami con corrispondenze, aperti", () => {
    expect(explorerRows("a", data, new Set(), "nota-c").map((r) => r.key)).toEqual(["p:b", "p:c", "n:nota-c"]);
  });
  it("espandi tutto", () => {
    expect(allBranchKeys("a", data).sort()).toEqual(["n:cartella", "p:b", "p:c", "t:b"]);
  });
});

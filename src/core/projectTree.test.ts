import { describe, expect, it } from "vitest";
import { canSetParent, descendantIds, expandSelection, projectPath, projectTree } from "./projectTree";
import type { Project } from "./types";

const p = (id: string, name: string, parentId?: string, status: Project["status"] = "active") => ({ id, name, parentId, status }) as Project;
const map = Object.fromEntries([p("a", "Cliente"), p("b", "Sede Milano", "a"), p("c", "Firewall", "b"), p("d", "Altro"), p("e", "Archiviato", "a", "archived"), p("x", "Orfano", "zzz")].map((x) => [x.id, x]));

describe("sottoprogetti", () => {
  it("percorso e discendenti", () => {
    expect(projectPath(map.c, map)).toBe("Cliente / Sede Milano / Firewall");
    expect(descendantIds("a", map).sort()).toEqual(["b", "c", "e"]);
    expect(expandSelection(["b", ""], map).sort()).toEqual(["", "b", "c"]);
  });
  it("niente cicli", () => {
    expect(canSetParent("a", "c", map)).toBe(false);
    expect(canSetParent("c", "a", map)).toBe(true);
    expect(canSetParent("a", "a", map)).toBe(false);
  });
  it("albero ordinato con i padri dei progetti filtrati", () => {
    expect(projectTree(map).map((t) => `${t.depth}:${t.project.id}`)).toEqual(["0:d", "0:a", "1:e", "1:b", "2:c", "0:x"]);
    const onlyC = projectTree(map, (x) => x.id === "c");
    expect(onlyC.map((t) => t.project.id)).toEqual(["a", "b", "c"]);
    expect(projectTree(map, (x) => x.status !== "archived").some((t) => t.project.id === "e")).toBe(false);
  });
});

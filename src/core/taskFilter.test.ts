import { describe, expect, it } from "vitest";
import { applyFilter, toggle } from "./taskFilter";
import type { Task } from "./types";

const t = (id: string, extra: Partial<Task>) => ({ id, priority: 0, ...extra }) as Task;
const all = [t("a", { projectId: "p1", priority: 3 }), t("b", { projectId: "p2", priority: 1, due: "2026-11-30" }), t("c", { priority: 4 }), t("d", { projectId: "p3", priority: 3 })];

describe("filtri attività", () => {
  it("più progetti insieme, anche senza progetto", () => {
    expect(applyFilter(all, { when: "all", projects: ["p1", "p2"], priorities: [] }, "2026-11-30").map((x) => x.id)).toEqual(["a", "b"]);
    expect(applyFilter(all, { when: "all", projects: [""], priorities: [] }, "2026-11-30").map((x) => x.id)).toEqual(["c"]);
  });
  it("più priorità insieme, combinate con progetti e data", () => {
    expect(applyFilter(all, { when: "all", projects: [], priorities: [3, 4] }, "2026-11-30").map((x) => x.id)).toEqual(["a", "c", "d"]);
    expect(applyFilter(all, { when: "all", projects: ["p1", "p3"], priorities: [3] }, "2026-11-30").map((x) => x.id)).toEqual(["a", "d"]);
    expect(applyFilter(all, { when: "today", projects: [], priorities: [1, 3] }, "2026-11-30").map((x) => x.id)).toEqual(["b"]);
  });
  it("toggle", () => expect(toggle(toggle([1], 2), 1)).toEqual([2]));
});

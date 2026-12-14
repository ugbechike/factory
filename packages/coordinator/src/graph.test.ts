import { expect, test } from "vitest";
import { recommend } from "./graph.ts";

const nodes = [
  { id: "A", title: "Api", priority: 1, blockedBy: [], touches: ["src/api.ts"] },
  { id: "B", title: "Ui", priority: 2, blockedBy: ["A"], touches: ["src/ui.ts"] },
  { id: "C", title: "Wait", priority: 1, blockedBy: ["Z"], touches: ["src/wait.ts"] },
  { id: "D", title: "Overlap", priority: 3, blockedBy: [], touches: ["src/api.ts"] },
  { id: "E", title: "Tie", priority: 4, blockedBy: [], touches: ["src/tie.ts"] },
  { id: "F", title: "Tie2", priority: 4, blockedBy: [], touches: ["src/tie.ts"] },
  { id: "G", title: "Foreign", priority: 5, blockedBy: [], touches: ["src/legacy.ts"] },
];

test("classifies independent, blocked, and stacked work without renaming branches", () => {
  const batch = recommend(nodes, {
    baseBranch: "main",
    existingBranches: ["main", "factory/A"],
    externalTouches: [{ branch: "feature/old", files: ["src/legacy.ts"] }],
  });
  const byId = Object.fromEntries(batch.items.map((item) => [item.id, item]));
  expect(batch.order).toEqual(["A", "B", "D", "E"]);
  expect(byId.A).toMatchObject({
    kind: "independent",
    parentBranch: "main",
    childBranch: "factory/A",
    prBase: "main",
    dispatch: true,
  });
  expect(byId.B).toMatchObject({
    kind: "stackable",
    parentBranch: "factory/A",
    childBranch: "factory/B",
    prBase: "factory/A",
    dispatch: true,
  });
  expect(byId.D).toMatchObject({ kind: "stackable", prBase: "factory/A", dispatch: true });
  expect(byId.C).toMatchObject({ kind: "blocked", dispatch: false });
  expect(byId.F?.kind).toBe("blocked");
  expect(byId.F?.reason.toLowerCase()).toContain("overlap");
  expect(byId.G?.kind).toBe("blocked");
  expect(byId.G?.reason).toContain("feature/old");
  expect(batch.items.filter((item) => item.childBranch === "factory/A")).toHaveLength(1);
});

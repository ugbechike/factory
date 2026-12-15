import { expect, test } from "vitest";
import { emptyProject } from "../../workflow/src/ticket.ts";
import { applyModelOverrides, inheritedModels, modelsFromConfig } from "./models.ts";
import { propose } from "./propose.ts";

const now = "2026-12-15T16:00:00.000Z";

test("project defaults inherit unless an explicit model is saved", () => {
  expect(modelsFromConfig({})).toEqual(inheritedModels());
  expect(modelsFromConfig({ implementModel: "sonnet", reviewModel: "opus" })).toMatchObject({
    discovery: "sonnet",
    planning: "sonnet",
    implementation: "sonnet",
    plan_review: "opus",
    code_review: "opus",
  });
  expect(
    modelsFromConfig({ reviewModel: "opus", models: { plan_review: "sonnet" } }).plan_review,
  ).toBe("sonnet");
  expect(
    modelsFromConfig({ reviewModel: "opus", models: { plan_review: "sonnet" } }).code_review,
  ).toBe("opus");
});

test("a batch can override one stage and the proposal shows the result", () => {
  const models = applyModelOverrides(inheritedModels(), { plan_review: "sonnet" });
  const state = propose(
    emptyProject({ projectId: "p", root: "/tmp/repo", baseBranch: "main", now }),
    [{ id: "LIN-1", title: "Fix login", priority: 1, blockedBy: [], touches: ["src/login.ts"] }],
    { baseBranch: "main", existingBranches: ["main"], externalTouches: [] },
    now,
    models,
  );
  expect(state.proposal?.models).toEqual({
    discovery: "inherit",
    planning: "inherit",
    plan_review: "sonnet",
    implementation: "inherit",
    code_review: "inherit",
  });
});

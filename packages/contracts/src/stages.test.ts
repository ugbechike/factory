import { expect, test } from "vitest";
import { STAGES } from "./stages.ts";

test("lifecycle order is the human-visible ticket path", () => {
  expect([...STAGES]).toEqual([
    "selected",
    "planning",
    "plan_review",
    "awaiting_approval",
    "implementation",
    "verification",
    "code_review",
    "resolve_findings",
    "awaiting_verification",
    "draft_pr",
    "pr_monitoring",
    "merged",
  ]);
});

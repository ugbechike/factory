import { expect, test } from "vitest";
import { createTicket } from "./ticket.ts";
import { transition } from "./transition.ts";

const now = "2026-12-15T16:00:00.000Z";
const later = "2026-12-15T16:05:00.000Z";

function implementing() {
  let ticket = transition(
    createTicket({ id: "LIN-1", title: "Fix login", priority: 1, now }),
    { type: "dispatch" },
    now,
  );
  ticket = transition(
    ticket,
    {
      type: "plan_ready",
      sessionId: "plan",
      model: "inherit",
      full: "Add a test.",
      overview: "Business objective: keep the plan.",
    },
    now,
  );
  ticket = transition(
    ticket,
    { type: "plan_reviewed", sessionId: "review", model: "inherit", findings: [] },
    now,
  );
  return transition(ticket, { type: "approve", revision: 1 }, now);
}

test("a model rejection pauses the stage and a replacement retries it without a new approval", () => {
  const approved = implementing();
  const rejected = transition(
    approved,
    { type: "model_rejected", stage: "implementation", model: "sonnet" },
    later,
  );
  expect(rejected.stage).toBe("implementation");
  expect(rejected.paused).toBe(true);
  expect(rejected.approval?.revision).toBe(1);
  expect(rejected.plans).toHaveLength(1);
  expect(rejected.attention?.detail).toContain("Implementation");
  expect(rejected.attention?.detail).toContain("sonnet");
  const retried = transition(
    rejected,
    { type: "replace_model", stage: "implementation", model: "opus" },
    later,
  );
  expect(retried.stage).toBe("implementation");
  expect(retried.paused).toBe(false);
  expect(retried.attention).toBeUndefined();
  expect(retried.approval?.revision).toBe(1);
  expect(retried.stageModels?.implementation).toBe("opus");
  expect(retried.plans).toHaveLength(1);
});

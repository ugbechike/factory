import { expect, test } from "vitest";
import { createTicket } from "./ticket.ts";
import { transition } from "./transition.ts";

const now = "2026-12-14T20:00:00.000Z";
const routine = {
  id: "f1",
  axis: "standards" as const,
  severity: "routine" as const,
  summary: "Rename the helper.",
  resolved: false,
};

function atCodeReview() {
  let ticket = createTicket({ id: "LIN-2", title: "Rename", priority: 2, now });
  const steps = [
    { type: "dispatch" } as const,
    {
      type: "plan_ready" as const,
      sessionId: "p",
      model: "sonnet",
      full: "rename",
      overview: "Rename the helper.",
    },
    { type: "plan_reviewed" as const, sessionId: "r", model: "opus", findings: [] },
    { type: "approve" as const, revision: 1 },
    { type: "implementation_done" as const, sessionId: "impl", model: "sonnet" },
    { type: "verification_done" as const, passed: true, summary: "tests passed" },
  ];
  for (const event of steps) ticket = transition(ticket, event, now);
  return ticket;
}

test("routine findings enter one repair and then stop being retried", () => {
  let ticket = transition(atCodeReview(), {
    type: "code_reviewed",
    sessionId: "code-review",
    model: "opus",
    findings: [routine],
  }, now);
  expect(ticket.stage).toBe("resolve_findings");
  expect(ticket.sessions.some((session) => session.id === "impl" && session.role === "implementer")).toBe(
    true,
  );
  expect(() =>
    transition(atCodeReview(), {
      type: "code_reviewed",
      sessionId: "impl",
      model: "opus",
      findings: [routine],
    }, now),
  ).toThrow(/session/);

  ticket = transition(ticket, { type: "findings_resolved", remaining: [routine] }, now);
  expect(ticket.stage).toBe("implementation");
  expect(ticket.repairLoops).toBe(1);

  ticket = transition(ticket, { type: "implementation_done", sessionId: "impl-2", model: "sonnet" }, now);
  ticket = transition(ticket, { type: "verification_done", passed: true, summary: "ok" }, now);
  ticket = transition(ticket, {
    type: "code_reviewed",
    sessionId: "code-review-2",
    model: "opus",
    findings: [routine],
  }, now);
  ticket = transition(ticket, { type: "findings_resolved", remaining: [routine] }, now);
  expect(ticket.repairLoops).toBe(2);
  expect(ticket.stage).toBe("implementation");

  ticket = transition(ticket, { type: "implementation_done", sessionId: "impl-3", model: "sonnet" }, now);
  ticket = transition(ticket, { type: "verification_done", passed: true, summary: "ok" }, now);
  ticket = transition(ticket, {
    type: "code_reviewed",
    sessionId: "code-review-3",
    model: "opus",
    findings: [routine],
  }, now);
  ticket = transition(ticket, { type: "findings_resolved", remaining: [routine] }, now);
  expect(ticket.stage).toBe("resolve_findings");
  expect(ticket.attention?.reason).toBe("unresolved_review");
  expect(ticket.repairLoops).toBe(2);
});

test("a clean code review waits for the human", () => {
  const ticket = transition(atCodeReview(), {
    type: "code_reviewed",
    sessionId: "code-review",
    model: "opus",
    findings: [],
  }, now);
  expect(ticket.stage).toBe("awaiting_verification");
  const verified = transition(ticket, { type: "human_verify" }, now);
  expect(verified.stage).toBe("draft_pr");
  const opened = transition(verified, { type: "pr_opened", url: "https://example.test/1", number: 4 }, now);
  expect(opened.stage).toBe("pr_monitoring");
  expect(opened.pr?.draft).toBe(true);
  expect(transition(opened, { type: "pr_merged" }, now).stage).toBe("merged");
});

test("failed verification returns to implementation until the repair limit", () => {
  let ticket = createTicket({ id: "LIN-3", title: "Red", priority: 1, now });
  for (const event of [
    { type: "dispatch" } as const,
    {
      type: "plan_ready" as const,
      sessionId: "p",
      model: "sonnet",
      full: "fix",
      overview: "Make the suite pass.",
    },
    { type: "plan_reviewed" as const, sessionId: "r", model: "opus", findings: [] },
    { type: "approve" as const, revision: 1 },
    { type: "implementation_done" as const, sessionId: "impl", model: "sonnet" },
  ]) {
    ticket = transition(ticket, event, now);
  }
  ticket = transition(ticket, { type: "verification_done", passed: false, summary: "1 failed" }, now);
  expect(ticket.stage).toBe("implementation");
  expect(ticket.repairLoops).toBe(1);
  expect(ticket.verification?.passed).toBe(false);
});

import { expect, test } from "vitest";
import { canApprove, planReviewCompleted } from "./present.ts";
import { createTicket } from "./ticket.ts";
import { TransitionError, transition } from "./transition.ts";

const now = "2026-12-14T20:00:00.000Z";
const later = "2026-12-14T20:05:00.000Z";

function selected() {
  return createTicket({ id: "LIN-1", title: "Fix login", priority: 1, now });
}

function reviewed() {
  let ticket = transition(selected(), { type: "dispatch" }, now);
  ticket = transition(
    ticket,
    {
      type: "plan_ready",
      sessionId: "planner-session",
      model: "sonnet",
      full: "Add a failing test, then the login check.",
      overview: "Business objective: stop failed logins from looping.",
    },
    now,
  );
  return transition(
    ticket,
    {
      type: "plan_reviewed",
      sessionId: "review-session",
      model: "opus",
      findings: [],
    },
    later,
  );
}

test("dispatch moves a selected ticket into planning", () => {
  expect(transition(selected(), { type: "dispatch" }, now).stage).toBe("planning");
});

test("a plan is not approvable before independent review", () => {
  const planned = transition(transition(selected(), { type: "dispatch" }, now), {
    type: "plan_ready",
    sessionId: "planner-session",
    model: "sonnet",
    full: "steps",
    overview: "Ship a safer login.",
  }, now);
  expect(planned.stage).toBe("plan_review");
  expect(planReviewCompleted(planned)).toBe(false);
  expect(canApprove(planned)).toBe(false);
  expect(() => transition(planned, { type: "approve", revision: 1 }, later)).toThrow(TransitionError);
});

test("clean review opens approval for that revision only", () => {
  const ticket = reviewed();
  expect(ticket.stage).toBe("awaiting_approval");
  expect(planReviewCompleted(ticket)).toBe(true);
  expect(canApprove(ticket)).toBe(true);
  expect(ticket.plans[0]?.revision).toBe(1);
  expect(ticket.plans[0]?.overviewOverBudget).toBe(false);
  const approved = transition(ticket, { type: "approve", revision: 1 }, later);
  expect(approved.stage).toBe("implementation");
  expect(approved.approval?.revision).toBe(1);
  expect(approved.metrics.humanInterventions).toBe(1);
  expect(() => transition(ticket, { type: "approve", revision: 0 }, later)).toThrow(/revision/);
});

test("a new plan revision invalidates the previous approval", () => {
  const approved = transition(reviewed(), { type: "approve", revision: 1 }, later);
  const revising = transition(approved, { type: "request_revision", note: "Cover lockout." }, later);
  expect(revising.stage).toBe("planning");
  expect(revising.approval).toBeUndefined();
  const replanned = transition(revising, {
    type: "plan_ready",
    sessionId: "planner-2",
    model: "sonnet",
    full: "Include lockout.",
    overview: "Add lockout after repeated failures.",
  }, later);
  expect(replanned.plans.at(-1)?.revision).toBe(2);
  expect(replanned.approval).toBeUndefined();
  expect(() => transition(reviewed(), { type: "approve", revision: 1 }, later)).not.toThrow();
});

test("material review findings block approval", () => {
  let ticket = transition(selected(), { type: "dispatch" }, now);
  ticket = transition(ticket, {
    type: "plan_ready",
    sessionId: "planner-session",
    model: "sonnet",
    full: "Change the billing rule.",
    overview: "This changes who gets charged.",
  }, now);
  ticket = transition(ticket, {
    type: "plan_reviewed",
    sessionId: "review-session",
    model: "opus",
    findings: [
      {
        id: "f1",
        axis: "plan",
        severity: "material",
        summary: "Billing policy is ambiguous.",
        resolved: false,
        attention: "ambiguous",
      },
    ],
  }, later);
  expect(planReviewCompleted(ticket)).toBe(true);
  expect(canApprove(ticket)).toBe(false);
  expect(ticket.attention?.reason).toBe("ambiguous");
  expect(ticket.stage).toBe("plan_review");
});

test("review cannot reuse an earlier session", () => {
  const planned = transition(transition(selected(), { type: "dispatch" }, now), {
    type: "plan_ready",
    sessionId: "same-session",
    model: "sonnet",
    full: "steps",
    overview: "Short overview.",
  }, now);
  expect(() =>
    transition(planned, {
      type: "plan_reviewed",
      sessionId: "same-session",
      model: "opus",
      findings: [],
    }, later),
  ).toThrow(/session/);
});

test("an oversized overview is flagged and still stored on the same revision", () => {
  const overview = Array.from({ length: 251 }, () => "word").join(" ");
  const planned = transition(transition(selected(), { type: "dispatch" }, now), {
    type: "plan_ready",
    sessionId: "planner-session",
    model: "sonnet",
    full: "detail",
    overview,
  }, now);
  expect(planned.plans[0]?.revision).toBe(1);
  expect(planned.plans[0]?.overview).toBe(overview);
  expect(planned.plans[0]?.full).toBe("detail");
  expect(planned.plans[0]?.overviewWordCount).toBe(251);
  expect(planned.plans[0]?.overviewOverBudget).toBe(true);
});

test("pause keeps the stage and resume continues it", () => {
  const paused = transition(transition(selected(), { type: "dispatch" }, now), { type: "pause" }, now);
  expect(paused.stage).toBe("planning");
  expect(paused.paused).toBe(true);
  expect(transition(paused, { type: "resume" }, later).paused).toBe(false);
});

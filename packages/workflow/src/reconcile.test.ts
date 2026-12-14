import { expect, test } from "vitest";
import { createTicket } from "./ticket.ts";
import { reconcileTicket } from "./reconcile.ts";
import { transition } from "./transition.ts";

const now = "2026-12-14T21:00:00.000Z";

function planning() {
  const ticket = transition(
    createTicket({ id: "LIN-9", title: "Work", priority: 1, now }),
    { type: "dispatch" },
    now,
  );
  return transition(ticket, { type: "agent_started", pid: 4242 }, now);
}

test("an interrupted agent does not advance the stage", () => {
  const result = reconcileTicket(
    planning(),
    {
      branches: ["main"],
      worktrees: [],
      openPrs: [],
      mergedPrs: [],
      livePids: [],
    },
    now,
  );
  expect(result.ticket.stage).toBe("planning");
  expect(result.ticket.agent.status).toBe("interrupted");
  expect(result.createBranch).toBe(false);
  expect(result.createPr).toBe(false);
});

test("an existing branch and dirty worktree are preserved", () => {
  const started = {
    ...planning(),
    branchPlan: {
      strategy: "independent" as const,
      parentBranch: "main",
      childBranch: "factory/LIN-9",
      prBase: "main",
      approved: true,
    },
  };
  const result = reconcileTicket(
    started,
    {
      branches: ["main", "factory/LIN-9"],
      worktrees: [{ path: "/tmp/wt", branch: "factory/LIN-9", dirty: true }],
      openPrs: [],
      mergedPrs: [],
      livePids: [4242],
    },
    now,
  );
  expect(result.createBranch).toBe(false);
  expect(result.preserveWork).toBe(true);
  expect(result.ticket.agent.status).toBe("running");
  expect(result.ticket.worktreePath).toBe("/tmp/wt");
});

test("an open pull request is attached instead of created again", () => {
  let ticket = createTicket({ id: "LIN-9", title: "Work", priority: 1, now });
  ticket = { ...ticket, stage: "draft_pr", branchPlan: {
    strategy: "independent",
    parentBranch: "main",
    childBranch: "factory/LIN-9",
    prBase: "main",
    approved: true,
  } };
  const result = reconcileTicket(
    ticket,
    {
      branches: ["factory/LIN-9"],
      worktrees: [],
      openPrs: [{ branch: "factory/LIN-9", number: 8, url: "https://example.test/8", draft: true }],
      mergedPrs: [],
      livePids: [],
    },
    now,
  );
  expect(result.createPr).toBe(false);
  expect(result.ticket.stage).toBe("pr_monitoring");
  expect(result.ticket.pr?.number).toBe(8);
});

test("a merged pull request completes monitoring", () => {
  const ticket = {
    ...createTicket({ id: "LIN-9", title: "Work", priority: 1, now }),
    stage: "pr_monitoring" as const,
    pr: { url: "https://example.test/8", number: 8, draft: true, state: "open" as const },
    branchPlan: {
      strategy: "independent" as const,
      parentBranch: "main",
      childBranch: "factory/LIN-9",
      prBase: "main",
      approved: true,
    },
  };
  const result = reconcileTicket(
    ticket,
    {
      branches: ["factory/LIN-9"],
      worktrees: [],
      openPrs: [],
      mergedPrs: [{ branch: "factory/LIN-9", number: 8, url: "https://example.test/8" }],
      livePids: [],
    },
    now,
  );
  expect(result.ticket.stage).toBe("merged");
  expect(result.ticket.pr?.state).toBe("merged");
});

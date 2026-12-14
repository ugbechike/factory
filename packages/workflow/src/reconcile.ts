import type { GitSnapshot, Ticket } from "@factory/contracts";

export type ReconcileResult = {
  ticket: Ticket;
  preserveWork: boolean;
  createBranch: boolean;
  createPr: boolean;
};

export function reconcileTicket(ticket: Ticket, snap: GitSnapshot, now: string): ReconcileResult {
  let next = ticket;
  const branch = ticket.branchPlan?.childBranch;
  const worktree = snap.worktrees.find((item) => item.branch === branch);
  if (worktree) next = { ...next, worktreePath: worktree.path };
  if (next.agent.status === "running" && (next.agent.pid === undefined || !snap.livePids.includes(next.agent.pid))) {
    next = { ...next, agent: { status: "interrupted" }, updatedAt: now };
  }
  const merged = branch ? snap.mergedPrs.find((item) => item.branch === branch) : undefined;
  const open = branch ? snap.openPrs.find((item) => item.branch === branch) : undefined;
  if (merged && next.stage === "pr_monitoring" && next.pr?.number === merged.number) {
    next = {
      ...next,
      stage: "merged",
      pr: { url: merged.url, number: merged.number, draft: false, state: "merged" },
      updatedAt: now,
    };
  } else if (open && (next.stage === "draft_pr" || next.stage === "pr_monitoring")) {
    next = {
      ...next,
      stage: "pr_monitoring",
      pr: next.pr ?? { url: open.url, number: open.number, draft: open.draft, state: "open" },
      updatedAt: now,
    };
  }
  const branchExists = branch ? snap.branches.includes(branch) : false;
  return {
    ticket: next,
    preserveWork: Boolean(worktree?.dirty),
    createBranch: Boolean(ticket.branchPlan?.approved && branch && !branchExists && next.agent.status !== "running"),
    createPr: next.stage === "draft_pr" && !open && !next.pr,
  };
}

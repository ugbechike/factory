import type { Ticket } from "@factory/contracts";

export function planReviewCompleted(ticket: Ticket): boolean {
  return ticket.sessions.some((session) => session.role === "plan-reviewer");
}

export function canApprove(ticket: Ticket): boolean {
  const material = ticket.findings.some((finding) => finding.severity === "material" && !finding.resolved);
  return (
    ticket.stage === "awaiting_approval" &&
    !ticket.paused &&
    !ticket.attention &&
    !material &&
    planReviewCompleted(ticket) &&
    ticket.plans.length > 0
  );
}

export function latestRevision(ticket: Ticket): number {
  return ticket.plans.at(-1)?.revision ?? 0;
}

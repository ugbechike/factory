import type { Finding, Ticket, TicketEvent } from "@factory/contracts";
import { canApprove, latestRevision } from "./present.ts";
import { countWords } from "./ticket.ts";
import {
  addSession,
  assertFresh,
  move,
  settleRoutine,
  TransitionError,
  withReview,
} from "./ticket-move.ts";

export function rejectModel(
  ticket: Ticket,
  event: Extract<TicketEvent, { type: "model_rejected" }>,
  now: string,
): Ticket {
  const chosen = event.model === "inherit" ? "the inherited Claude model" : event.model;
  return {
    ...ticket,
    paused: true,
    attention: {
      reason: "model_unavailable",
      detail: `${stageLabel(event.stage)} could not use ${chosen}. Work done so far is unchanged. Retry with: factory retry-model ${ticket.id} --stage ${event.stage} --model <model>`,
    },
    updatedAt: now,
  };
}

export function replaceModel(
  ticket: Ticket,
  event: Extract<TicketEvent, { type: "replace_model" }>,
  now: string,
): Ticket {
  if (ticket.attention?.reason !== "model_unavailable")
    throw new TransitionError("no model rejection to retry");
  if (event.stage !== ticket.stage)
    throw new TransitionError(`model replacement applies to ${ticket.stage}`);
  return {
    ...ticket,
    paused: false,
    attention: undefined,
    stageModels: { ...ticket.stageModels, [event.stage]: event.model },
    metrics: { ...ticket.metrics, humanInterventions: ticket.metrics.humanInterventions + 1 },
    updatedAt: now,
  };
}

export function planReady(
  ticket: Ticket,
  event: Extract<TicketEvent, { type: "plan_ready" }>,
  now: string,
): Ticket {
  const words = countWords(event.overview);
  const revision = latestRevision(ticket) + 1;
  return move(addSession(ticket, "planner", event.sessionId, event.model), "plan_review", now, {
    plans: [
      ...ticket.plans,
      {
        revision,
        full: event.full,
        overview: event.overview,
        overviewWordCount: words,
        overviewOverBudget: words > 250,
        createdAt: now,
      },
    ],
    approval: undefined,
    attention: undefined,
  });
}

export function planReviewed(
  ticket: Ticket,
  event: Extract<TicketEvent, { type: "plan_reviewed" }>,
  now: string,
): Ticket {
  assertFresh(ticket, event.sessionId);
  const next = addSession(ticket, "plan-reviewer", event.sessionId, event.model);
  const material = event.findings.find(
    (finding) => finding.severity === "material" && !finding.resolved,
  );
  const findings = event.findings.map(settleRoutine);
  if (material) {
    return {
      ...withReview(next, findings),
      attention: { reason: material.attention ?? "scope", detail: material.summary },
      updatedAt: now,
    };
  }
  return move(withReview(next, findings), "awaiting_approval", now, { attention: undefined });
}

export function approve(ticket: Ticket, revision: number, now: string): Ticket {
  if (!canApprove(ticket)) throw new TransitionError(`cannot approve from ${ticket.stage}`);
  if (revision !== latestRevision(ticket))
    throw new TransitionError(`revision ${revision} is stale`);
  return move(ticket, "implementation", now, {
    approval: { revision, at: now, by: "human" },
    human: true,
    attention: undefined,
  });
}

export function requestRevision(ticket: Ticket, note: string, now: string): Ticket {
  if (!["awaiting_approval", "plan_review", "implementation"].includes(ticket.stage))
    throw new TransitionError(`cannot revise from ${ticket.stage}`);
  return move(ticket, "planning", now, {
    approval: undefined,
    attention: undefined,
    human: true,
    revisionNote: note,
  });
}

export function doneImplementing(
  ticket: Ticket,
  event: Extract<TicketEvent, { type: "implementation_done" }>,
  now: string,
): Ticket {
  return move(
    addSession(ticket, "implementer", event.sessionId, event.model),
    "verification",
    now,
    { agent: { status: "succeeded" } },
  );
}

export function verified(
  ticket: Ticket,
  event: Extract<TicketEvent, { type: "verification_done" }>,
  now: string,
): Ticket {
  const verification = { passed: event.passed, summary: event.summary, at: now };
  if (event.passed) return move(ticket, "code_review", now, { verification });
  if (ticket.repairLoops >= 2)
    return {
      ...ticket,
      verification,
      attention: { reason: "unresolved_review", detail: event.summary },
      updatedAt: now,
    };
  return move(ticket, "implementation", now, { verification, repairLoops: ticket.repairLoops + 1 });
}

export function codeReviewed(
  ticket: Ticket,
  event: Extract<TicketEvent, { type: "code_reviewed" }>,
  now: string,
): Ticket {
  assertFresh(ticket, event.sessionId);
  const next = withReview(
    addSession(ticket, "code-reviewer", event.sessionId, event.model),
    event.findings,
  );
  if (event.findings.length === 0) return move(next, "awaiting_verification", now);
  return move(next, "resolve_findings", now);
}

export function resolved(ticket: Ticket, remaining: Finding[], now: string): Ticket {
  const open = remaining.filter((finding) => !finding.resolved);
  if (open.length === 0)
    return move(ticket, "awaiting_verification", now, {
      findings: remaining,
      attention: undefined,
    });
  const material = open.find((finding) => finding.severity === "material");
  if (material || ticket.repairLoops >= 2) {
    return {
      ...ticket,
      findings: remaining,
      attention: {
        reason: material?.attention ?? "unresolved_review",
        detail: open.map((finding) => finding.summary).join("; "),
      },
      updatedAt: now,
    };
  }
  return move(ticket, "implementation", now, {
    findings: remaining,
    repairLoops: ticket.repairLoops + 1,
  });
}

function stageLabel(stage: string): string {
  if (stage === "plan_review") return "Plan review";
  if (stage === "code_review") return "Code review";
  return stage.charAt(0).toUpperCase() + stage.slice(1);
}

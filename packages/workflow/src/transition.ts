import type { Finding, ProjectState, SessionRole, Ticket, TicketEvent } from "@factory/contracts";
import { canApprove, latestRevision } from "./present.ts";
import { countWords } from "./ticket.ts";

export class TransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransitionError";
  }
}

const MAX_REPAIR_LOOPS = 2;

export function transition(ticket: Ticket, event: TicketEvent, now: string): Ticket {
  if (ticket.paused && event.type !== "resume") throw new TransitionError(`paused during ${event.type}`);
  switch (event.type) {
    case "dispatch":
      return move(requireStage(ticket, "selected"), "planning", now, { metrics: startMetrics(ticket, now) });
    case "pause":
      return { ...ticket, paused: true, updatedAt: now };
    case "resume":
      return {
        ...ticket,
        paused: false,
        agent: ticket.agent.status === "interrupted" ? { status: "idle" } : ticket.agent,
        updatedAt: now,
      };
    case "agent_started":
      return { ...ticket, agent: { status: "running", ...(event.pid ? { pid: event.pid } : {}), startedAt: now }, updatedAt: now };
    case "escalate":
      return { ...ticket, attention: { reason: event.reason, detail: event.detail }, updatedAt: now };
    case "plan_ready":
      return planReady(requireStage(ticket, "planning"), event, now);
    case "plan_reviewed":
      return planReviewed(requireStage(ticket, "plan_review"), event, now);
    case "approve":
      return approve(ticket, event.revision, now);
    case "request_revision":
      return requestRevision(ticket, event.note, now);
    case "implementation_done":
      return doneImplementing(requireStage(ticket, "implementation"), event, now);
    case "verification_done":
      return verified(requireStage(ticket, "verification"), event, now);
    case "code_reviewed":
      return codeReviewed(requireStage(ticket, "code_review"), event, now);
    case "findings_resolved":
      return resolved(requireStage(ticket, "resolve_findings"), event.remaining, now);
    case "human_verify":
      return move(requireStage(ticket, "awaiting_verification"), "draft_pr", now, { human: true });
    case "pr_opened":
      return move(requireStage(ticket, "draft_pr"), "pr_monitoring", now, {
        pr: { url: event.url, number: event.number, draft: true, state: "open" },
      });
    case "pr_merged":
      return move(requireStage(ticket, "pr_monitoring"), "merged", now, {
        pr: { ...(ticket.pr ?? { url: "", number: 0, draft: false, state: "merged" }), draft: false, state: "merged" },
      });
    default:
      return ticket;
  }
}

export function applyDecision(state: ProjectState, ticketId: string, event: TicketEvent, now: string): ProjectState {
  const index = state.tickets.findIndex((ticket) => ticket.id === ticketId);
  const current = state.tickets[index];
  if (!current) throw new TransitionError(`unknown ticket ${ticketId}`);
  const tickets = state.tickets.slice();
  tickets[index] = transition(current, event, now);
  return { ...state, tickets, updatedAt: now };
}

function planReady(ticket: Ticket, event: Extract<TicketEvent, { type: "plan_ready" }>, now: string): Ticket {
  const words = countWords(event.overview);
  const revision = latestRevision(ticket) + 1;
  return move(addSession(ticket, "planner", event.sessionId, event.model), "plan_review", now, {
    plans: [...ticket.plans, { revision, full: event.full, overview: event.overview, overviewWordCount: words, overviewOverBudget: words > 250, createdAt: now }],
    approval: undefined,
    attention: undefined,
  });
}

function planReviewed(ticket: Ticket, event: Extract<TicketEvent, { type: "plan_reviewed" }>, now: string): Ticket {
  assertFresh(ticket, event.sessionId);
  const next = addSession(ticket, "plan-reviewer", event.sessionId, event.model);
  const material = event.findings.find((finding) => finding.severity === "material" && !finding.resolved);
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

function approve(ticket: Ticket, revision: number, now: string): Ticket {
  if (!canApprove(ticket)) throw new TransitionError(`cannot approve from ${ticket.stage}`);
  if (revision !== latestRevision(ticket)) throw new TransitionError(`revision ${revision} is stale`);
  return move(ticket, "implementation", now, { approval: { revision, at: now, by: "human" }, human: true, attention: undefined });
}

function requestRevision(ticket: Ticket, note: string, now: string): Ticket {
  if (!["awaiting_approval", "plan_review", "implementation"].includes(ticket.stage)) {
    throw new TransitionError(`cannot revise from ${ticket.stage}`);
  }
  return move(ticket, "planning", now, { approval: undefined, attention: undefined, human: true, revisionNote: note });
}

function doneImplementing(ticket: Ticket, event: Extract<TicketEvent, { type: "implementation_done" }>, now: string): Ticket {
  return move(addSession(ticket, "implementer", event.sessionId, event.model), "verification", now, {
    agent: { status: "succeeded" },
  });
}

function verified(ticket: Ticket, event: Extract<TicketEvent, { type: "verification_done" }>, now: string): Ticket {
  const verification = { passed: event.passed, summary: event.summary, at: now };
  if (event.passed) return move(ticket, "code_review", now, { verification });
  if (ticket.repairLoops >= MAX_REPAIR_LOOPS) {
    return { ...ticket, verification, attention: { reason: "unresolved_review", detail: event.summary }, updatedAt: now };
  }
  return move(ticket, "implementation", now, { verification, repairLoops: ticket.repairLoops + 1 });
}

function codeReviewed(ticket: Ticket, event: Extract<TicketEvent, { type: "code_reviewed" }>, now: string): Ticket {
  assertFresh(ticket, event.sessionId);
  const next = withReview(addSession(ticket, "code-reviewer", event.sessionId, event.model), event.findings);
  if (event.findings.length === 0) return move(next, "awaiting_verification", now);
  return move(next, "resolve_findings", now);
}

function resolved(ticket: Ticket, remaining: Finding[], now: string): Ticket {
  const open = remaining.filter((finding) => !finding.resolved);
  if (open.length === 0) return move(ticket, "awaiting_verification", now, { findings: remaining, attention: undefined });
  const material = open.find((finding) => finding.severity === "material");
  if (material || ticket.repairLoops >= MAX_REPAIR_LOOPS) {
    return { ...ticket, findings: remaining, attention: { reason: material?.attention ?? "unresolved_review", detail: open.map((finding) => finding.summary).join("; ") }, updatedAt: now };
  }
  return move(ticket, "implementation", now, { findings: remaining, repairLoops: ticket.repairLoops + 1 });
}

function settleRoutine(finding: Finding): Finding {
  if (finding.severity !== "routine" || finding.resolved) return finding;
  return { ...finding, resolved: true, resolution: finding.resolution ?? "routine; proceed" };
}

function assertFresh(ticket: Ticket, sessionId: string) {
  if (ticket.sessions.some((session) => session.id === sessionId)) {
    throw new TransitionError("review requires a fresh session");
  }
}

function addSession(ticket: Ticket, role: SessionRole, id: string, model: string): Ticket {
  if (ticket.sessions.some((session) => session.id === id)) return ticket;
  return { ...ticket, sessions: [...ticket.sessions, { role, id, model }] };
}

function withReview(ticket: Ticket, findings: Finding[]): Ticket {
  return { ...ticket, findings, metrics: { ...ticket.metrics, reviewCycles: ticket.metrics.reviewCycles + 1 } };
}

function requireStage(ticket: Ticket, stage: Ticket["stage"]): Ticket {
  if (ticket.stage !== stage) throw new TransitionError(`expected ${stage} but found ${ticket.stage}`);
  return ticket;
}

function startMetrics(ticket: Ticket, now: string): Ticket["metrics"] {
  return { ...ticket.metrics, startedAt: ticket.metrics.startedAt ?? now };
}

function move(ticket: Ticket, stage: Ticket["stage"], now: string, patch: Partial<Ticket> & { human?: boolean } = {}): Ticket {
  const { human, ...rest } = patch;
  const elapsed = Date.parse(now) - Date.parse(ticket.metrics.stageEnteredAt);
  const metrics = {
    ...(rest.metrics ?? ticket.metrics),
    stageEnteredAt: now,
    humanInterventions: ticket.metrics.humanInterventions + (human ? 1 : 0),
    stageDurationsMs: {
      ...ticket.metrics.stageDurationsMs,
      [ticket.stage]: (ticket.metrics.stageDurationsMs[ticket.stage] ?? 0) + (Number.isFinite(elapsed) ? Math.max(elapsed, 0) : 0),
    },
  };
  return { ...ticket, ...rest, stage, metrics, updatedAt: now, approval: "approval" in rest ? rest.approval : ticket.approval, attention: "attention" in rest ? rest.attention : ticket.attention };
}

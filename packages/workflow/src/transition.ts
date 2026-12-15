import type { ProjectState, Ticket, TicketEvent } from "@factory/contracts";
import {
  approve,
  codeReviewed,
  doneImplementing,
  planReady,
  planReviewed,
  rejectModel,
  replaceModel,
  requestRevision,
  resolved,
  verified,
} from "./advance.ts";
import { move, requireStage, startMetrics, TransitionError } from "./ticket-move.ts";

export { TransitionError } from "./ticket-move.ts";

export function transition(ticket: Ticket, event: TicketEvent, now: string): Ticket {
  if (ticket.paused && event.type !== "resume" && event.type !== "replace_model")
    throw new TransitionError(`paused during ${event.type}`);
  switch (event.type) {
    case "dispatch":
      return move(requireStage(ticket, "selected"), "planning", now, {
        metrics: startMetrics(ticket, now),
      });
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
      return {
        ...ticket,
        agent: { status: "running", ...(event.pid ? { pid: event.pid } : {}), startedAt: now },
        updatedAt: now,
      };
    case "escalate":
      return {
        ...ticket,
        attention: { reason: event.reason, detail: event.detail },
        updatedAt: now,
      };
    case "model_rejected":
      return rejectModel(ticket, event, now);
    case "replace_model":
      return replaceModel(ticket, event, now);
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
        pr: {
          ...(ticket.pr ?? { url: "", number: 0, draft: false, state: "merged" }),
          draft: false,
          state: "merged",
        },
      });
    default:
      return ticket;
  }
}

export function applyDecision(
  state: ProjectState,
  ticketId: string,
  event: TicketEvent,
  now: string,
): ProjectState {
  const index = state.tickets.findIndex((ticket) => ticket.id === ticketId);
  const current = state.tickets[index];
  if (!current) throw new TransitionError(`unknown ticket ${ticketId}`);
  const tickets = state.tickets.slice();
  tickets[index] = transition(current, event, now);
  return { ...state, tickets, updatedAt: now };
}

import type { BatchItem, ProjectState, StageModels } from "@factory/contracts";
import { createTicket } from "@factory/workflow";
import { transition } from "@factory/workflow";
import { recommend, type GraphNode, type RepoContext } from "./graph.ts";

export function propose(
  state: ProjectState,
  discovered: GraphNode[],
  context: RepoContext,
  now: string,
  models?: StageModels,
): ProjectState {
  const batch = recommend(discovered, context);
  return {
    ...state,
    updatedAt: now,
    proposal: {
      id: `batch-${now}`,
      createdAt: now,
      items: batch.items,
      order: batch.order,
      approved: false,
      ...(models ? { models } : {}),
    },
  };
}

export function approveBatch(state: ProjectState, proposalId: string, now: string): ProjectState {
  const proposal = state.proposal;
  if (!proposal || proposal.id !== proposalId) throw new Error(`unknown proposal ${proposalId}`);
  if (proposal.approved) return state;
  return {
    ...state,
    updatedAt: now,
    proposal: { ...proposal, approved: true },
    tickets: mergeTickets(state, proposal.items, now),
  };
}

function mergeTickets(state: ProjectState, items: BatchItem[], now: string) {
  const kept = new Map(state.tickets.map((ticket) => [ticket.id, ticket]));
  const next = items.map((item) => {
    const prior = kept.get(item.id);
    if (prior && prior.stage !== "selected") return prior;
    return ticketFromItem(item, now);
  });
  for (const ticket of state.tickets) {
    if (!next.some((item) => item.id === ticket.id)) next.push(ticket);
  }
  return next;
}

function ticketFromItem(item: BatchItem, now: string) {
  const ticket = {
    ...createTicket({
      id: item.id,
      title: item.title,
      priority: item.priority,
      blockedBy: item.blockedBy,
      now,
    }),
    branchPlan: {
      strategy: item.kind === "stackable" ? ("stacked" as const) : ("independent" as const),
      parentBranch: item.parentBranch,
      childBranch: item.childBranch,
      prBase: item.prBase,
      approved: item.dispatch,
    },
  };
  if (!item.dispatch)
    return { ...ticket, attention: { reason: "blocker" as const, detail: item.reason } };
  return transition(ticket, { type: "dispatch" }, now);
}

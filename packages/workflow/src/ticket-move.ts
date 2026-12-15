import type { Finding, SessionRole, Ticket } from "@factory/contracts";

export class TransitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransitionError";
  }
}

export function requireStage(ticket: Ticket, stage: Ticket["stage"]): Ticket {
  if (ticket.stage !== stage)
    throw new TransitionError(`expected ${stage} but found ${ticket.stage}`);
  return ticket;
}

export function startMetrics(ticket: Ticket, now: string): Ticket["metrics"] {
  return { ...ticket.metrics, startedAt: ticket.metrics.startedAt ?? now };
}

export function addSession(ticket: Ticket, role: SessionRole, id: string, model: string): Ticket {
  if (ticket.sessions.some((session) => session.id === id)) return ticket;
  return { ...ticket, sessions: [...ticket.sessions, { role, id, model }] };
}

export function assertFresh(ticket: Ticket, sessionId: string) {
  if (ticket.sessions.some((session) => session.id === sessionId))
    throw new TransitionError("review requires a fresh session");
}

export function withReview(ticket: Ticket, findings: Finding[]): Ticket {
  return {
    ...ticket,
    findings,
    metrics: { ...ticket.metrics, reviewCycles: ticket.metrics.reviewCycles + 1 },
  };
}

export function settleRoutine(finding: Finding): Finding {
  if (finding.severity !== "routine" || finding.resolved) return finding;
  return { ...finding, resolved: true, resolution: finding.resolution ?? "routine; proceed" };
}

export function move(
  ticket: Ticket,
  stage: Ticket["stage"],
  now: string,
  patch: Partial<Ticket> & { human?: boolean } = {},
): Ticket {
  const { human, ...rest } = patch;
  const elapsed = Date.parse(now) - Date.parse(ticket.metrics.stageEnteredAt);
  const metrics = {
    ...(rest.metrics ?? ticket.metrics),
    stageEnteredAt: now,
    humanInterventions: ticket.metrics.humanInterventions + (human ? 1 : 0),
    stageDurationsMs: {
      ...ticket.metrics.stageDurationsMs,
      [ticket.stage]:
        (ticket.metrics.stageDurationsMs[ticket.stage] ?? 0) +
        (Number.isFinite(elapsed) ? Math.max(elapsed, 0) : 0),
    },
  };
  return {
    ...ticket,
    ...rest,
    stage,
    metrics,
    updatedAt: now,
    approval: "approval" in rest ? rest.approval : ticket.approval,
    attention: "attention" in rest ? rest.attention : ticket.attention,
  };
}

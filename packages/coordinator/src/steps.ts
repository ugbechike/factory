import { randomUUID } from "node:crypto";
import type { Finding, ModelStage, ProjectState, Ticket } from "@factory/contracts";
import { transition } from "@factory/workflow";
import { stageModel } from "./models.ts";
import {
  codeReviewPrompt,
  findingsSchema,
  implementPrompt,
  planReviewPrompt,
  plannerPrompt,
} from "./prompts.ts";
import type { ClaudeResult, ExecuteDeps } from "./execute.ts";

export async function runStage(
  ticket: Ticket,
  state: ProjectState,
  cwd: string,
  deps: ExecuteDeps,
): Promise<Ticket> {
  switch (ticket.stage) {
    case "planning":
      return askPlan(ticket, state, cwd, deps);
    case "plan_review":
      return askReview(ticket, state, cwd, deps, "plan-reviewer");
    case "resolve_findings":
      return transition(
        ticket,
        {
          type: "findings_resolved",
          remaining: ticket.findings.filter((finding) => !finding.resolved),
        },
        deps.now(),
      );
    case "implementation":
      return askImplement(ticket, state, cwd, deps);
    case "verification":
      return verify(ticket, cwd, deps);
    case "code_review":
      return askReview(ticket, state, cwd, deps, "code-reviewer");
    case "draft_pr":
      return openPr(ticket, cwd, deps);
    default:
      return ticket;
  }
}

async function askPlan(
  ticket: Ticket,
  state: ProjectState,
  cwd: string,
  deps: ExecuteDeps,
): Promise<Ticket> {
  const result = await deps.claude({
    role: "planner",
    model: chosen(ticket, state, deps, "planning"),
    sessionId: randomUUID(),
    permissionMode: "plan",
    cwd,
    prompt: plannerPrompt(ticket.title, ticket.body, ticket.revisionNote),
  });
  if (!result.ok) return fail(ticket, result, deps.now(), "planning");
  const body = record(result.structured, { full: result.text, overview: result.text });
  return transition(
    { ...ticket, worktreePath: cwd },
    {
      type: "plan_ready",
      sessionId: result.sessionId,
      model: result.model,
      full: String(body.full ?? result.text),
      overview: String(body.overview ?? result.text),
    },
    deps.now(),
  );
}

async function askReview(
  ticket: Ticket,
  state: ProjectState,
  cwd: string,
  deps: ExecuteDeps,
  role: "plan-reviewer" | "code-reviewer",
): Promise<Ticket> {
  const stage: ModelStage = role === "plan-reviewer" ? "plan_review" : "code_review";
  const result = await deps.claude({
    role,
    model: chosen(ticket, state, deps, stage),
    sessionId: randomUUID(),
    permissionMode: "plan",
    cwd,
    jsonSchema: findingsSchema,
    prompt:
      role === "plan-reviewer"
        ? planReviewPrompt(ticket.plans.at(-1)?.full ?? "")
        : codeReviewPrompt(ticket.plans.at(-1)?.full ?? ""),
  });
  if (!result.ok) return fail(ticket, result, deps.now(), stage);
  const findings = findingsOf(result.structured);
  if (!findings)
    return transition(
      ticket,
      {
        type: "escalate",
        reason: "blocker",
        detail: "Review did not return a findings list. It was not treated as approval.",
      },
      deps.now(),
    );
  const now = deps.now();
  return role === "plan-reviewer"
    ? transition(
        ticket,
        { type: "plan_reviewed", sessionId: result.sessionId, model: result.model, findings },
        now,
      )
    : transition(
        ticket,
        { type: "code_reviewed", sessionId: result.sessionId, model: result.model, findings },
        now,
      );
}

async function askImplement(
  ticket: Ticket,
  state: ProjectState,
  cwd: string,
  deps: ExecuteDeps,
): Promise<Ticket> {
  const result = await deps.claude({
    role: "implementer",
    model: chosen(ticket, state, deps, "implementation"),
    sessionId: randomUUID(),
    permissionMode: "acceptEdits",
    cwd,
    prompt: implementPrompt(ticket.plans.at(-1)?.full ?? ticket.title),
  });
  if (!result.ok) return fail(ticket, result, deps.now(), "implementation");
  return transition(
    ticket,
    { type: "implementation_done", sessionId: result.sessionId, model: result.model },
    deps.now(),
  );
}

async function verify(ticket: Ticket, cwd: string, deps: ExecuteDeps): Promise<Ticket> {
  const result = await deps.verify(cwd);
  return transition(
    ticket,
    { type: "verification_done", passed: result.passed, summary: result.summary },
    deps.now(),
  );
}

async function openPr(ticket: Ticket, cwd: string, deps: ExecuteDeps): Promise<Ticket> {
  const plan = ticket.branchPlan;
  if (!plan?.approved)
    return transition(
      ticket,
      { type: "escalate", reason: "blocker", detail: "Branch plan is not approved." },
      deps.now(),
    );
  const pr = await deps.openDraftPr({
    cwd,
    base: plan.prBase,
    head: plan.childBranch,
    title: ticket.title,
  });
  return transition(ticket, { type: "pr_opened", url: pr.url, number: pr.number }, deps.now());
}

function chosen(ticket: Ticket, state: ProjectState, deps: ExecuteDeps, stage: ModelStage): string {
  return stageModel(ticket, state.proposal?.models, deps.models, stage);
}

function fail(ticket: Ticket, result: ClaudeResult, now: string, stage: ModelStage): Ticket {
  if (result.modelMissing)
    return transition(
      ticket,
      { type: "model_rejected", stage, model: result.model || "inherit" },
      now,
    );
  const reason = result.authExpired ? "permissions" : "blocker";
  return transition(
    ticket,
    { type: "escalate", reason, detail: result.text || "Agent run failed." },
    now,
  );
}

function record(
  value: unknown,
  fallback: { full: string; overview: string },
): { full?: string; overview?: string } {
  if (!value || typeof value !== "object") return fallback;
  return value as { full?: string; overview?: string };
}

function findingsOf(value: unknown): Finding[] | undefined {
  if (!value || typeof value !== "object" || !("findings" in value)) return undefined;
  const findings = (value as { findings?: unknown }).findings;
  return Array.isArray(findings) ? (findings as Finding[]) : undefined;
}

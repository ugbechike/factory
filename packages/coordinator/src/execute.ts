import { createHash, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Finding, GitSnapshot, ProjectState, Ticket } from "@factory/contracts";
import { reconcileTicket, transition } from "@factory/workflow";
import { ensureWorktree } from "@factory/worktrees";
import { codeReviewPrompt, findingsSchema, implementPrompt, planReviewPrompt, plannerPrompt } from "./prompts.ts";

export type ClaudeRole = "planner" | "plan-reviewer" | "implementer" | "code-reviewer" | "discovery";

export type ClaudeRequest = {
  role: ClaudeRole;
  model: string;
  sessionId: string;
  permissionMode: "plan" | "acceptEdits" | "default";
  cwd: string;
  prompt: string;
  jsonSchema?: object;
};

export type ClaudeResult = {
  ok: boolean;
  sessionId: string;
  model: string;
  text: string;
  structured?: unknown;
  authExpired?: boolean;
  modelMissing?: boolean;
};

export type ExecuteDeps = {
  now: () => string;
  models: { implement: string; review: string; reviewAvailable: boolean };
  claude: (request: ClaudeRequest) => Promise<ClaudeResult>;
  verify: (cwd: string) => Promise<{ passed: boolean; summary: string }>;
  openDraftPr: (input: { cwd: string; base: string; head: string; title: string }) => Promise<{ url: string; number: number }>;
  inspect: (root: string) => Promise<GitSnapshot>;
};

const RUNNABLE = new Set(["planning", "plan_review", "implementation", "verification", "code_review", "resolve_findings", "draft_pr"]);

export async function executeTick(state: ProjectState, deps: ExecuteDeps): Promise<ProjectState> {
  const snap = await deps.inspect(state.root);
  const now = deps.now();
  const current: ProjectState = {
    ...state,
    updatedAt: now,
    tickets: state.tickets.map((ticket) => reconcileTicket(ticket, snap, now).ticket),
  };
  const order = current.proposal?.order ?? [];
  const ticket = [...current.tickets].sort((left, right) => rank(left.id, order) - rank(right.id, order)).find((item) => isRunnable(item, current.tickets));
  if (!ticket) return current;
  const next = await runOne(ticket, current, deps);
  return replace(current, next, deps.now());
}

async function runOne(ticket: Ticket, state: ProjectState, deps: ExecuteDeps): Promise<Ticket> {
  const cwd = await workspace(ticket, state);
  switch (ticket.stage) {
    case "planning":
      return askPlan(ticket, cwd, deps);
    case "plan_review":
      return askReview(ticket, cwd, deps, "plan-reviewer");
    case "resolve_findings":
      return transition(ticket, { type: "findings_resolved", remaining: ticket.findings.filter((finding) => !finding.resolved) }, deps.now());
    case "implementation":
      return askImplement(ticket, cwd, deps);
    case "verification":
      return verify(ticket, cwd, deps);
    case "code_review":
      return askReview(ticket, cwd, deps, "code-reviewer");
    case "draft_pr":
      return openPr(ticket, cwd, deps);
    default:
      return ticket;
  }
}

async function askPlan(ticket: Ticket, cwd: string, deps: ExecuteDeps): Promise<Ticket> {
  const result = await deps.claude({
    role: "planner",
    model: deps.models.implement,
    sessionId: randomUUID(),
    permissionMode: "plan",
    cwd,
    prompt: plannerPrompt(ticket.title, ticket.body, ticket.revisionNote),
  });
  if (!result.ok) return fail(ticket, result, deps.now());
  const body = record(result.structured, { full: result.text, overview: result.text });
  return transition({ ...ticket, worktreePath: cwd }, {
    type: "plan_ready",
    sessionId: result.sessionId,
    model: result.model,
    full: String(body.full ?? result.text),
    overview: String(body.overview ?? result.text),
  }, deps.now());
}

async function askReview(ticket: Ticket, cwd: string, deps: ExecuteDeps, role: "plan-reviewer" | "code-reviewer"): Promise<Ticket> {
  if (!deps.models.reviewAvailable || deps.models.review === "") {
    return transition(ticket, { type: "escalate", reason: "model_unavailable", detail: "Review model is unavailable and was not substituted." }, deps.now());
  }
  const result = await deps.claude({
    role,
    model: deps.models.review,
    sessionId: randomUUID(),
    permissionMode: "plan",
    cwd,
    jsonSchema: findingsSchema,
    prompt: role === "plan-reviewer" ? planReviewPrompt(ticket.plans.at(-1)?.full ?? "") : codeReviewPrompt(ticket.plans.at(-1)?.full ?? ""),
  });
  if (!result.ok) return fail(ticket, result, deps.now());
  const findings = findingsOf(result.structured);
  if (!findings) {
    return transition(ticket, { type: "escalate", reason: "blocker", detail: "Review did not return a findings list. It was not treated as approval." }, deps.now());
  }
  const now = deps.now();
  return role === "plan-reviewer"
    ? transition(ticket, { type: "plan_reviewed", sessionId: result.sessionId, model: result.model, findings }, now)
    : transition(ticket, { type: "code_reviewed", sessionId: result.sessionId, model: result.model, findings }, now);
}

async function askImplement(ticket: Ticket, cwd: string, deps: ExecuteDeps): Promise<Ticket> {
  const result = await deps.claude({
    role: "implementer",
    model: deps.models.implement,
    sessionId: randomUUID(),
    permissionMode: "acceptEdits",
    cwd,
    prompt: implementPrompt(ticket.plans.at(-1)?.full ?? ticket.title),
  });
  if (!result.ok) return fail(ticket, result, deps.now());
  return transition(ticket, { type: "implementation_done", sessionId: result.sessionId, model: result.model }, deps.now());
}

async function verify(ticket: Ticket, cwd: string, deps: ExecuteDeps): Promise<Ticket> {
  const result = await deps.verify(cwd);
  return transition(ticket, { type: "verification_done", passed: result.passed, summary: result.summary }, deps.now());
}

async function openPr(ticket: Ticket, cwd: string, deps: ExecuteDeps): Promise<Ticket> {
  const plan = ticket.branchPlan;
  if (!plan?.approved) return transition(ticket, { type: "escalate", reason: "blocker", detail: "Branch plan is not approved." }, deps.now());
  const pr = await deps.openDraftPr({ cwd, base: plan.prBase, head: plan.childBranch, title: ticket.title });
  return transition(ticket, { type: "pr_opened", url: pr.url, number: pr.number }, deps.now());
}

async function workspace(ticket: Ticket, state: ProjectState): Promise<string> {
  if (ticket.worktreePath) return ticket.worktreePath;
  const plan = ticket.branchPlan;
  if (!plan?.approved) return state.root;
  const base = process.env.FACTORY_WORKTREES ?? (process.env.FACTORY_HOME ? join(process.env.FACTORY_HOME, "worktrees") : join(tmpdir(), "factory-worktrees"));
  const stamp = createHash("sha256").update(state.root).digest("hex").slice(0, 8);
  const created = await ensureWorktree({
    repo: state.root,
    worktreePath: join(base, state.projectId, stamp, ticket.id),
    branch: plan.childBranch,
    startPoint: plan.parentBranch,
  });
  ticket.worktreePath = created.path;
  return created.path;
}

function fail(ticket: Ticket, result: ClaudeResult, now: string): Ticket {
  if (result.modelMissing) {
    return transition(ticket, { type: "escalate", reason: "model_unavailable", detail: result.text || "Review model is unavailable." }, now);
  }
  const reason = result.authExpired ? "permissions" : "blocker";
  return transition(ticket, { type: "escalate", reason, detail: result.text || "Agent run failed." }, now);
}

function record(value: unknown, fallback: { full: string; overview: string }): { full?: string; overview?: string } {
  if (!value || typeof value !== "object") return fallback;
  return value as { full?: string; overview?: string };
}

function findingsOf(value: unknown): Finding[] | undefined {
  if (!value || typeof value !== "object" || !("findings" in value)) return undefined;
  const findings = (value as { findings?: unknown }).findings;
  return Array.isArray(findings) ? (findings as Finding[]) : undefined;
}

function rank(id: string, order: string[]): number {
  const index = order.indexOf(id);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

function isRunnable(ticket: Ticket, tickets: Ticket[]): boolean {
  if (ticket.paused || ticket.attention || ticket.agent.status === "running" || ticket.agent.status === "interrupted" || !RUNNABLE.has(ticket.stage)) return false;
  if (ticket.branchPlan?.strategy !== "stacked") return true;
  const parent = tickets.find((item) => item.branchPlan?.childBranch === ticket.branchPlan?.parentBranch);
  const started = new Set(["implementation", "verification", "code_review", "resolve_findings", "awaiting_verification", "draft_pr", "pr_monitoring", "merged"]);
  return Boolean(parent && started.has(parent.stage));
}

function replace(state: ProjectState, ticket: Ticket, now: string): ProjectState {
  return { ...state, updatedAt: now, tickets: state.tickets.map((item) => (item.id === ticket.id ? ticket : item)) };
}

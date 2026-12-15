import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GitSnapshot, ProjectState, StageModels, Ticket } from "@factory/contracts";
import { reconcileTicket } from "@factory/workflow";
import { ensureWorktree } from "@factory/worktrees";
import { runStage } from "./steps.ts";

export type ClaudeRole =
  "planner" | "plan-reviewer" | "implementer" | "code-reviewer" | "discovery";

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
  models: StageModels;
  claude: (request: ClaudeRequest) => Promise<ClaudeResult>;
  verify: (cwd: string) => Promise<{ passed: boolean; summary: string }>;
  openDraftPr: (input: {
    cwd: string;
    base: string;
    head: string;
    title: string;
  }) => Promise<{ url: string; number: number }>;
  inspect: (root: string) => Promise<GitSnapshot>;
};

const RUNNABLE = new Set([
  "planning",
  "plan_review",
  "implementation",
  "verification",
  "code_review",
  "resolve_findings",
  "draft_pr",
]);

export async function executeTick(state: ProjectState, deps: ExecuteDeps): Promise<ProjectState> {
  const snap = await deps.inspect(state.root);
  const now = deps.now();
  const current: ProjectState = {
    ...state,
    updatedAt: now,
    tickets: state.tickets.map((ticket) => reconcileTicket(ticket, snap, now).ticket),
  };
  const order = current.proposal?.order ?? [];
  const ticket = [...current.tickets]
    .sort((left, right) => rank(left.id, order) - rank(right.id, order))
    .find((item) => isRunnable(item, current.tickets));
  if (!ticket) return current;
  const next = await runOne(ticket, current, deps);
  return replace(current, next, deps.now());
}

async function runOne(ticket: Ticket, state: ProjectState, deps: ExecuteDeps): Promise<Ticket> {
  return runStage(ticket, state, await workspace(ticket, state), deps);
}

async function workspace(ticket: Ticket, state: ProjectState): Promise<string> {
  if (ticket.worktreePath) return ticket.worktreePath;
  const plan = ticket.branchPlan;
  if (!plan?.approved) return state.root;
  const base =
    process.env.FACTORY_WORKTREES ??
    (process.env.FACTORY_HOME
      ? join(process.env.FACTORY_HOME, "worktrees")
      : join(tmpdir(), "factory-worktrees"));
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

function rank(id: string, order: string[]): number {
  const index = order.indexOf(id);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

function isRunnable(ticket: Ticket, tickets: Ticket[]): boolean {
  if (
    ticket.paused ||
    ticket.attention ||
    ticket.agent.status === "running" ||
    ticket.agent.status === "interrupted" ||
    !RUNNABLE.has(ticket.stage)
  )
    return false;
  if (ticket.branchPlan?.strategy !== "stacked") return true;
  const parent = tickets.find(
    (item) => item.branchPlan?.childBranch === ticket.branchPlan?.parentBranch,
  );
  const started = new Set([
    "implementation",
    "verification",
    "code_review",
    "resolve_findings",
    "awaiting_verification",
    "draft_pr",
    "pr_monitoring",
    "merged",
  ]);
  return Boolean(parent && started.has(parent.stage));
}

function replace(state: ProjectState, ticket: Ticket, now: string): ProjectState {
  return {
    ...state,
    updatedAt: now,
    tickets: state.tickets.map((item) => (item.id === ticket.id ? ticket : item)),
  };
}

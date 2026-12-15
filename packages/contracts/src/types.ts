import type { Stage } from "./stages.ts";

export type AttentionReason =
  | "business"
  | "security"
  | "ambiguous"
  | "scope"
  | "blocker"
  | "unresolved_review"
  | "model_unavailable"
  | "permissions";

export type Finding = {
  id: string;
  axis: "spec" | "standards" | "plan";
  severity: "routine" | "material";
  summary: string;
  resolution?: string;
  resolved: boolean;
  attention?: AttentionReason;
};

export type PlanRevision = {
  revision: number;
  full: string;
  overview: string;
  overviewWordCount: number;
  overviewOverBudget: boolean;
  createdAt: string;
};

export type Approval = { revision: number; at: string; by: "human" };

export type BranchPlan = {
  strategy: "independent" | "stacked";
  parentBranch: string;
  childBranch: string;
  prBase: string;
  approved: boolean;
};

export type ModelStage =
  "discovery" | "planning" | "plan_review" | "implementation" | "code_review";

export type StageModels = Record<ModelStage, string>;

export type SessionRole = "planner" | "plan-reviewer" | "implementer" | "code-reviewer";

export type SessionRef = { role: SessionRole; id: string; model: string };

export type PullRequestRef = {
  url: string;
  number: number;
  draft: boolean;
  state: "open" | "merged" | "closed" | "unknown";
};

export type Ticket = {
  id: string;
  title: string;
  url?: string;
  body?: string;
  priority: number;
  stage: Stage;
  blockedBy: string[];
  branchPlan?: BranchPlan;
  worktreePath?: string;
  sessions: SessionRef[];
  plans: PlanRevision[];
  approval?: Approval;
  findings: Finding[];
  verification?: { passed: boolean; summary: string; at: string };
  pr?: PullRequestRef;
  repairLoops: number;
  revisionNote?: string;
  stageModels?: Partial<StageModels>;
  attention?: { reason: AttentionReason; detail: string };
  paused: boolean;
  agent: {
    status: "idle" | "running" | "interrupted" | "failed" | "succeeded";
    pid?: number;
    startedAt?: string;
  };
  metrics: {
    startedAt?: string;
    stageEnteredAt: string;
    humanInterventions: number;
    reviewCycles: number;
    stageDurationsMs: Record<string, number>;
  };
  updatedAt: string;
};

export type BatchItem = {
  id: string;
  title: string;
  kind: "independent" | "blocked" | "stackable";
  reason: string;
  parentBranch: string;
  childBranch: string;
  prBase: string;
  dispatch: boolean;
  priority: number;
  blockedBy: string[];
  touches: string[];
};

export type BatchProposal = {
  id: string;
  createdAt: string;
  items: BatchItem[];
  order: string[];
  approved: boolean;
  models?: StageModels;
};

export type ProjectState = {
  version: 1;
  projectId: string;
  root: string;
  remote?: string;
  baseBranch: string;
  proposal?: BatchProposal;
  tickets: Ticket[];
  updatedAt: string;
};

export type GitSnapshot = {
  branches: string[];
  worktrees: { path: string; branch: string; dirty: boolean }[];
  openPrs: { branch: string; number: number; url: string; draft: boolean }[];
  mergedPrs: { branch: string; number: number; url: string }[];
  livePids: number[];
};

export type TicketEvent =
  | { type: "dispatch" }
  | { type: "plan_ready"; sessionId: string; model: string; full: string; overview: string }
  | { type: "plan_reviewed"; sessionId: string; model: string; findings: Finding[] }
  | { type: "approve"; revision: number }
  | { type: "request_revision"; note: string }
  | { type: "implementation_done"; sessionId: string; model: string }
  | { type: "verification_done"; passed: boolean; summary: string }
  | { type: "code_reviewed"; sessionId: string; model: string; findings: Finding[] }
  | { type: "findings_resolved"; remaining: Finding[] }
  | { type: "human_verify" }
  | { type: "pr_opened"; url: string; number: number }
  | { type: "pr_merged" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "model_rejected"; stage: ModelStage; model: string }
  | { type: "replace_model"; stage: ModelStage; model: string }
  | { type: "agent_started"; pid?: number }
  | { type: "escalate"; reason: AttentionReason; detail: string };

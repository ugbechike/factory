export const STAGES = [
  "selected",
  "planning",
  "plan_review",
  "awaiting_approval",
  "implementation",
  "verification",
  "code_review",
  "resolve_findings",
  "awaiting_verification",
  "draft_pr",
  "pr_monitoring",
  "merged",
] as const;

export type Stage = (typeof STAGES)[number];

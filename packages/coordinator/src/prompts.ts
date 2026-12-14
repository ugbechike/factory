export const findingsSchema = {
  type: "object",
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          axis: { type: "string" },
          severity: { type: "string" },
          summary: { type: "string" },
          resolution: { type: "string" },
          attention: { type: "string" },
        },
        required: ["id", "axis", "severity", "summary"],
      },
    },
  },
  required: ["findings"],
} as const;

export function plannerPrompt(title: string, body: string | undefined, note?: string): string {
  return [
    `Write a plan for ticket ${title}.`,
    body ?? "",
    note ? `The previous revision was rejected: ${note}` : "",
    "Return JSON with full and overview.",
    "The overview is the human version of the same revision: business objective, approach, decisions, risks, and verification.",
    "Keep the overview under 250 words.",
    "Do not edit files.",
  ].join("\n");
}

export function planReviewPrompt(full: string): string {
  return [
    "You are an independent plan reviewer. You did not write this plan.",
    "Return JSON findings. Use severity material for business, security, ambiguity, or scope issues.",
    "Use severity routine for ordinary engineering notes and include a resolution.",
    full,
  ].join("\n");
}

export function implementPrompt(full: string): string {
  return [
    "Implement the approved plan in this worktree.",
    "Follow the repository's own instructions and test commands.",
    "Use test-driven development where the plan names a behavior.",
    "Do not push, merge, comment, or force-push.",
    full,
  ].join("\n");
}

export function codeReviewPrompt(full: string): string {
  return [
    "You are an independent code reviewer. You did not implement this change.",
    "Review the worktree against this approved plan on two axes: spec and standards.",
    "Return JSON with a findings array. An empty array means you found nothing.",
    "Do not edit files.",
    full,
  ].join("\n");
}

import type { ModelStage, StageModels } from "@factory/contracts";

export const MODEL_STAGES = [
  "discovery",
  "planning",
  "plan_review",
  "implementation",
  "code_review",
] as const;

export function inheritedModels(): StageModels {
  return {
    discovery: "inherit",
    planning: "inherit",
    plan_review: "inherit",
    implementation: "inherit",
    code_review: "inherit",
  };
}

export function applyModelOverrides(
  base: StageModels,
  overrides: Partial<StageModels>,
): StageModels {
  const next = { ...base };
  for (const stage of MODEL_STAGES) {
    const value = overrides[stage];
    if (value) next[stage] = value;
  }
  return next;
}

export function modelsFromConfig(config: {
  implementModel?: string;
  reviewModel?: string;
  models?: Partial<StageModels>;
}): StageModels {
  const chosen = config.models ?? {};
  const implement = config.implementModel || "";
  const review = config.reviewModel || "";
  return {
    discovery: chosen.discovery || implement || "inherit",
    planning: chosen.planning || implement || "inherit",
    implementation: chosen.implementation || implement || "inherit",
    plan_review: chosen.plan_review || review || "inherit",
    code_review: chosen.code_review || review || "inherit",
  };
}

export function stageModel(
  ticket: { stageModels?: Partial<StageModels> },
  batch: StageModels | undefined,
  fallback: StageModels,
  stage: ModelStage,
): string {
  return ticket.stageModels?.[stage] || batch?.[stage] || fallback[stage] || "inherit";
}

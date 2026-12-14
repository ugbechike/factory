import type { ProjectState, Ticket } from "@factory/contracts";

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function createTicket(input: {
  id: string;
  title: string;
  priority?: number;
  url?: string;
  body?: string;
  blockedBy?: string[];
  now: string;
}): Ticket {
  return {
    id: input.id,
    title: input.title,
    ...(input.url ? { url: input.url } : {}),
    ...(input.body ? { body: input.body } : {}),
    priority: input.priority ?? 3,
    stage: "selected",
    blockedBy: input.blockedBy ?? [],
    sessions: [],
    plans: [],
    findings: [],
    repairLoops: 0,
    paused: false,
    agent: { status: "idle" },
    metrics: {
      stageEnteredAt: input.now,
      humanInterventions: 0,
      reviewCycles: 0,
      stageDurationsMs: {},
    },
    updatedAt: input.now,
  };
}

export function emptyProject(input: {
  projectId: string;
  root: string;
  remote?: string;
  baseBranch: string;
  now: string;
}): ProjectState {
  return {
    version: 1,
    projectId: input.projectId,
    root: input.root,
    ...(input.remote ? { remote: input.remote } : {}),
    baseBranch: input.baseBranch,
    tickets: [],
    updatedAt: input.now,
  };
}

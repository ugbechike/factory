export type Ticket = {
  id: string;
  title: string;
  stage: string;
  paused: boolean;
  repairLoops: number;
  blockedBy: string[];
  attention?: { reason: string; detail: string };
  plans: {
    revision: number;
    full: string;
    overview: string;
    overviewWordCount: number;
    overviewOverBudget: boolean;
  }[];
  approval?: { revision: number };
  findings: {
    id: string;
    severity: string;
    summary: string;
    resolution?: string;
    resolved: boolean;
  }[];
  sessions: { role: string; id: string; model: string }[];
  verification?: { passed: boolean; summary: string };
  pr?: { url: string; number: number; draft: boolean; state: string };
  branchPlan?: { parentBranch: string; childBranch: string; prBase: string; approved: boolean };
  metrics: {
    humanInterventions: number;
    reviewCycles: number;
    stageDurationsMs: Record<string, number>;
  };
  agent: { status: string };
};

export type ProjectState = {
  projectId: string;
  root: string;
  proposal?: {
    id: string;
    approved: boolean;
    order: string[];
    models?: Record<string, string>;
    items: {
      id: string;
      kind: string;
      reason: string;
      parentBranch: string;
      childBranch: string;
      prBase: string;
    }[];
  };
  tickets: Ticket[];
};

async function request(path: string, init?: RequestInit) {
  const token = sessionStorage.getItem("factory-token") ?? "";
  const response = await fetch(path, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json() as Promise<unknown>;
}

export function listProjects() {
  return request("/api/projects") as Promise<{
    projects: { projectId: string; root: string; ticketCount: number }[];
  }>;
}

export function loadProject(id: string) {
  return request(`/api/projects/${id}`) as Promise<ProjectState>;
}

export function act(
  projectId: string,
  ticketId: string,
  action: string,
  body: Record<string, unknown>,
) {
  return request(`/api/projects/${projectId}/tickets/${ticketId}/${action}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function approveBatch(projectId: string, proposalId: string) {
  return request(`/api/projects/${projectId}/batch/approve`, {
    method: "POST",
    body: JSON.stringify({ proposalId }),
  });
}

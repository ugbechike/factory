import { existsSync, readdirSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import type { ProjectState } from "@factory/contracts";
import { approveBatch } from "@factory/coordinator";
import { readJson, statePath, withFileLock, writeJsonAtomic } from "@factory/persistence";
import { applyDecision } from "@factory/workflow";
import { bodyOf, eventFor, send } from "./http.ts";

export async function handleProject(request: IncomingMessage, response: ServerResponse, home: string, url: URL) {
  const parts = url.pathname.split("/").filter(Boolean);
  if (request.method === "GET" && url.pathname === "/api/projects") return send(response, 200, { projects: listProjects(home) });
  const projectId = parts[2] ?? "";
  const file = statePath(home, projectId);
  if (!projectId || !existsSync(file)) return send(response, 404, { error: "unknown project" });
  if (request.method === "GET") return send(response, 200, readJson(file));
  const body = await bodyOf(request);
  const now = new Date().toISOString();
  try {
    const next = await withFileLock(file, () => {
      const state = readJson(file) as ProjectState;
      const updated = parts[3] === "batch"
        ? approveBatch(state, String(body.proposalId ?? state.proposal?.id ?? ""), now)
        : applyDecision(state, parts[4] ?? "", eventFor(parts[5] ?? "approve", body), now);
      writeJsonAtomic(file, updated);
      return updated;
    });
    return send(response, 200, next);
  } catch (error) {
    return send(response, 409, { error: error instanceof Error ? error.message : "conflict" });
  }
}

export function listProjects(home: string): { projectId: string; root: string; ticketCount: number }[] {
  const root = join(home, "projects");
  if (!existsSync(root)) return [];
  return readdirSync(root).flatMap((entry) => {
    const file = join(root, entry, "state.json");
    if (!existsSync(file)) return [];
    const state = readJson(file) as ProjectState;
    return [{ projectId: state.projectId, root: state.root, ticketCount: state.tickets.length }];
  });
}

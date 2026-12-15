import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { ProjectState } from "@factory/contracts";
import { executeTick, modelsFromConfig } from "@factory/coordinator";
import { loadConfig, readJson, withFileLock, writeJsonAtomic } from "@factory/persistence";
import { inspectProject, openDraftPr, runClaude, verifyProject } from "./runner.ts";

function mergeResult(
  started: ProjectState,
  produced: ProjectState,
  latest: ProjectState,
): ProjectState {
  const startedAt = new Map(started.tickets.map((ticket) => [ticket.id, ticket.updatedAt]));
  const producedById = new Map(produced.tickets.map((ticket) => [ticket.id, ticket]));
  return {
    ...latest,
    updatedAt: produced.updatedAt,
    tickets: latest.tickets.map((ticket) =>
      ticket.updatedAt !== startedAt.get(ticket.id)
        ? ticket
        : (producedById.get(ticket.id) ?? ticket),
    ),
  };
}

export async function workerLoop(home: string, stopped: () => boolean) {
  while (!stopped()) {
    await workerPass(home);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

async function workerPass(home: string) {
  const projects = join(home, "projects");
  if (!existsSync(projects)) return;
  const config = loadConfig(home);
  for (const entry of readdirSync(projects)) {
    const file = join(projects, entry, "state.json");
    if (!existsSync(file)) continue;
    const started = readJson(file) as ProjectState;
    writeJsonAtomic(join(home, "activity.json"), {
      projectId: started.projectId,
      at: new Date().toISOString(),
    });
    try {
      const produced = await executeTick(started, {
        now: () => new Date().toISOString(),
        models: modelsFromConfig(config),
        claude: runClaude,
        verify: verifyProject,
        openDraftPr,
        inspect: inspectProject,
      });
      await withFileLock(file, () => {
        const latest = readJson(file) as ProjectState;
        writeJsonAtomic(file, mergeResult(started, produced, latest));
      });
    } catch (error) {
      writeJsonAtomic(join(home, "worker-error.json"), {
        message: error instanceof Error ? error.message : "worker failed",
        at: new Date().toISOString(),
      });
    }
  }
}

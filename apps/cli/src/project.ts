import type { ProjectState } from "@factory/contracts";
import { emptyProject } from "@factory/workflow";
import { factoryHome, projectKey, readJson, statePath, withFileLock, writeJsonAtomic } from "@factory/persistence";
import { existsSync } from "node:fs";
import { defaultBranch, gitRemote, gitRoot } from "@factory/worktrees";

export async function openProject(cwd = process.cwd()) {
  const root = await gitRoot(cwd);
  const remote = await gitRemote(root);
  const home = factoryHome();
  const key = projectKey(root, remote);
  const file = statePath(home, key);
  const state = existsSync(file)
    ? (readJson(file) as ProjectState)
    : emptyProject({ projectId: key, root, ...(remote ? { remote } : {}), baseBranch: await defaultBranch(root), now: new Date().toISOString() });
  if (!existsSync(file)) writeJsonAtomic(file, state);
  return { home, key, file, state, root, remote };
}

export function updateProject(file: string, change: (state: ProjectState) => ProjectState) {
  return withFileLock(file, () => {
    const next = change(readJson(file) as ProjectState);
    writeJsonAtomic(file, next);
    return next;
  });
}

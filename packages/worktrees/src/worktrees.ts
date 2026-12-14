import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { promisify } from "node:util";

const exec = promisify(execFile);

export type WorktreeRecord = { path: string; branch: string; dirty: boolean };

export async function ensureWorktree(input: {
  repo: string;
  worktreePath: string;
  branch: string;
  startPoint: string;
}): Promise<{ path: string; created: boolean; dirty: boolean }> {
  if (input.branch.startsWith("-") || input.startPoint.startsWith("-")) {
    throw new Error("refusing flag-like ref");
  }
  const existing = (await listWorktrees(input.repo)).find((entry) => entry.branch === input.branch);
  if (existing) return { path: canonical(existing.path), created: false, dirty: existing.dirty };
  const branches = await listBranches(input.repo);
  if (branches.includes(input.branch)) {
    await git(input.repo, ["worktree", "add", input.worktreePath, input.branch]);
    return { path: canonical(input.worktreePath), created: true, dirty: false };
  }
  await git(input.repo, ["worktree", "add", "-b", input.branch, input.worktreePath, input.startPoint]);
  return { path: canonical(input.worktreePath), created: true, dirty: false };
}

export async function inspectRepo(root: string): Promise<{ branches: string[]; worktrees: WorktreeRecord[] }> {
  return { branches: await listBranches(root), worktrees: await listWorktrees(root) };
}

export async function listBranches(repo: string): Promise<string[]> {
  const { stdout } = await git(repo, ["branch", "--format", "%(refname:short)"]);
  return stdout.split("\n").map((line) => line.trim()).filter(Boolean);
}

export async function listWorktrees(repo: string): Promise<WorktreeRecord[]> {
  const { stdout } = await git(repo, ["worktree", "list", "--porcelain"]);
  const records: WorktreeRecord[] = [];
  for (const block of stdout.split(/\n\n+/)) {
    const path = /^worktree (.+)$/m.exec(block)?.[1];
    const branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1];
    if (!path || !branch) continue;
    const dirty = await isDirty(path);
    records.push({ path, branch, dirty });
  }
  return records;
}

async function isDirty(repo: string): Promise<boolean> {
  const { stdout } = await git(repo, ["status", "--porcelain"]);
  return stdout.trim().length > 0;
}

function canonical(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

function git(repo: string, args: string[]) {
  return exec("git", args, { cwd: repo });
}

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { ensureWorktree } from "./worktrees.ts";

const env = {
  ...process.env,
  GIT_AUTHOR_NAME: "Factory Test",
  GIT_AUTHOR_EMAIL: "factory@example.com",
  GIT_COMMITTER_NAME: "Factory Test",
  GIT_COMMITTER_EMAIL: "factory@example.com",
};

function git(repo: string, args: string[]) {
  execFileSync("git", args, { cwd: repo, env });
}

function initRepo() {
  const repo = mkdtempSync(join(tmpdir(), "factory-repo-"));
  git(repo, ["init", "-b", "main"]);
  writeFileSync(join(repo, "README.md"), "base\n");
  git(repo, ["add", "README.md"]);
  git(repo, ["commit", "-m", "init"]);
  return repo;
}

test("a worktree is created once and dirty files stay put", async () => {
  const repo = initRepo();
  const worktreePath = join(tmpdir(), `factory-wt-${Date.now()}`);
  const first = await ensureWorktree({
    repo,
    worktreePath,
    branch: "factory/LIN-1",
    startPoint: "main",
  });
  expect(first.created).toBe(true);
  writeFileSync(join(first.path, "notes.txt"), "keep me\n");
  const second = await ensureWorktree({
    repo,
    worktreePath: `${worktreePath}-other`,
    branch: "factory/LIN-1",
    startPoint: "main",
  });
  expect(second.created).toBe(false);
  expect(second.path).toBe(first.path);
  expect(readFileSync(join(first.path, "notes.txt"), "utf8")).toBe("keep me\n");
  const listed = execFileSync("git", ["branch", "--list", "factory/LIN-1"], { cwd: repo, env }).toString();
  expect(listed.match(/factory\/LIN-1/g)).toHaveLength(1);
});

test("a stacked branch starts at the parent branch", async () => {
  const repo = initRepo();
  const parentPath = join(tmpdir(), `factory-parent-${Date.now()}`);
  await ensureWorktree({ repo, worktreePath: parentPath, branch: "factory/A", startPoint: "main" });
  writeFileSync(join(parentPath, "api.txt"), "parent\n");
  git(parentPath, ["add", "api.txt"]);
  git(parentPath, ["commit", "-m", "parent"]);
  const childPath = join(tmpdir(), `factory-child-${Date.now()}`);
  await ensureWorktree({
    repo,
    worktreePath: childPath,
    branch: "factory/B",
    startPoint: "factory/A",
  });
  expect(readFileSync(join(childPath, "api.txt"), "utf8")).toBe("parent\n");
});

test("force and flag-like refs are refused", async () => {
  const repo = initRepo();
  await expect(
    ensureWorktree({ repo, worktreePath: "/tmp/nope", branch: "--force", startPoint: "main" }),
  ).rejects.toThrow(/ref/i);
});

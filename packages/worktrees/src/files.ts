import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

export async function gitRoot(cwd: string): Promise<string> {
  const { stdout } = await exec("git", ["rev-parse", "--show-toplevel"], { cwd });
  return stdout.trim();
}

export async function gitRemote(cwd: string): Promise<string | undefined> {
  try {
    const { stdout } = await exec("git", ["remote", "get-url", "origin"], { cwd });
    const remote = stdout.trim();
    return remote || undefined;
  } catch {
    return undefined;
  }
}

export async function defaultBranch(repo: string): Promise<string> {
  for (const name of ["main", "master"]) {
    try {
      await exec("git", ["rev-parse", "--verify", "--quiet", name], { cwd: repo });
      return name;
    } catch {
      continue;
    }
  }
  return "main";
}

export async function changedFiles(repo: string, base: string, branch: string): Promise<string[]> {
  try {
    const { stdout } = await exec("git", ["diff", "--name-only", `${base}...${branch}`], { cwd: repo });
    return stdout.split("\n").map((line) => line.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

export async function listPullRequests(repo: string): Promise<{ open: { branch: string; number: number; url: string; draft: boolean }[]; merged: { branch: string; number: number; url: string }[] }> {
  try {
    const { stdout } = await exec("gh", ["pr", "list", "--state", "all", "--limit", "50", "--json", "number,url,headRefName,isDraft,state"], { cwd: repo });
    const rows = JSON.parse(stdout) as { number: number; url: string; headRefName: string; isDraft: boolean; state: string }[];
    return {
      open: rows.filter((row) => row.state === "OPEN").map((row) => ({ branch: row.headRefName, number: row.number, url: row.url, draft: row.isDraft })),
      merged: rows.filter((row) => row.state === "MERGED").map((row) => ({ branch: row.headRefName, number: row.number, url: row.url })),
    };
  } catch {
    return { open: [], merged: [] };
  }
}

import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { promisify } from "node:util";
import type { ClaudeRequest, ClaudeResult } from "@factory/coordinator";
import { buildClaudeArgs, parseClaudeOutput } from "@factory/claude-adapter";
import { inspectRepo, listPullRequests } from "@factory/worktrees";

const exec = promisify(execFile);

export async function runClaude(request: ClaudeRequest): Promise<ClaudeResult> {
  const tools = request.permissionMode === "acceptEdits" ? ["Read", "Edit", "Write", "Grep", "Glob"] : ["Read", "Grep", "Glob"];
  const args = buildClaudeArgs({
    prompt: request.prompt,
    model: request.model,
    sessionId: request.sessionId,
    permissionMode: request.permissionMode,
    tools,
    ...(request.jsonSchema ? { jsonSchema: request.jsonSchema } : {}),
  });
  try {
    const stdout = (await exec("claude", args, { cwd: request.cwd, maxBuffer: 20_000_000, timeout: 30 * 60 * 1000 })).stdout;
    return claudeResult(request, parseClaudeOutput(stdout), true);
  } catch (error) {
    const failed = error as { stdout?: string; stderr?: string };
    const stdout = failed.stdout ?? "";
    if (!stdout.trim().startsWith("{")) {
      return { ok: false, sessionId: request.sessionId, model: request.model, text: failed.stderr || "Claude exited" };
    }
    return claudeResult(request, parseClaudeOutput(stdout), false);
  }
}

function claudeResult(request: ClaudeRequest, parsed: ReturnType<typeof parseClaudeOutput>, processOk: boolean): ClaudeResult {
  return {
    ok: processOk && parsed.ok,
    authExpired: parsed.authExpired,
    modelMissing: parsed.modelMissing,
    sessionId: parsed.sessionId || request.sessionId,
    model: request.model,
    text: parsed.text,
    ...(parsed.structured !== undefined ? { structured: parsed.structured } : {}),
  };
}

export async function inspectProject(root: string) {
  const repo = await inspectRepo(root);
  const pulls = await listPullRequests(root);
  return { ...repo, openPrs: pulls.open, mergedPrs: pulls.merged, livePids: [process.pid] };
}

export async function verifyProject(cwd: string): Promise<{ passed: boolean; summary: string }> {
  const command = verifyCommand(cwd);
  try {
    const { stdout } = await exec(command[0] ?? "npm", command.slice(1), { cwd, timeout: 15 * 60 * 1000 });
    return { passed: true, summary: stdout.trim().slice(-2000) || `${command.join(" ")} passed` };
  } catch (error) {
    const failed = error as { stdout?: string; stderr?: string };
    return { passed: false, summary: `${failed.stdout ?? ""}\n${failed.stderr ?? ""}`.trim().slice(-2000) };
  }
}

export async function openDraftPr(input: { cwd: string; base: string; head: string; title: string }) {
  const existing = await listPullRequests(input.cwd);
  const found = existing.open.find((pull) => pull.branch === input.head);
  if (found) return { url: found.url, number: found.number };
  const { stdout } = await exec("gh", ["pr", "create", "--draft", "--base", input.base, "--head", input.head, "--title", input.title, "--body", "Opened by factory as a draft. Factory does not merge or comment."], { cwd: input.cwd });
  const url = stdout.trim();
  const number = Number(url.match(/\/pull\/(\d+)/)?.[1] ?? "0");
  return { url, number };
}

function verifyCommand(cwd: string): string[] {
  const file = `${cwd}/package.json`;
  if (!existsSync(file)) return ["npm", "test"];
  const pack = JSON.parse(readFileSync(file, "utf8")) as { scripts?: { test?: string }; packageManager?: string };
  if (!pack.scripts?.test) return ["npm", "test"];
  return pack.packageManager?.startsWith("pnpm") || existsSync(`${cwd}/pnpm-lock.yaml`) ? ["pnpm", "test"] : ["npm", "test"];
}

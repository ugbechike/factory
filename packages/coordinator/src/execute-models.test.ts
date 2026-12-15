import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { executeTick, type ClaudeRequest } from "./execute.ts";
import { inheritedModels } from "./models.ts";
import { approveBatch, propose } from "./propose.ts";
import { emptyProject } from "../../workflow/src/ticket.ts";
import { inspectRepo } from "../../worktrees/src/worktrees.ts";

const env = {
  ...process.env,
  GIT_AUTHOR_NAME: "Factory Test",
  GIT_AUTHOR_EMAIL: "factory@example.com",
  GIT_COMMITTER_NAME: "Factory Test",
  GIT_COMMITTER_EMAIL: "factory@example.com",
};

function initRepo() {
  const repo = mkdtempSync(join(tmpdir(), "factory-model-"));
  execFileSync("git", ["init", "-b", "main"], { cwd: repo, env });
  writeFileSync(join(repo, "README.md"), "base\n");
  execFileSync("git", ["add", "README.md"], { cwd: repo, env });
  execFileSync("git", ["commit", "-m", "init"], { cwd: repo, env });
  return repo;
}

function deps(
  now: () => string,
  claude: (
    call: ClaudeRequest,
  ) => Promise<{
    ok: boolean;
    sessionId: string;
    model: string;
    text: string;
    structured?: unknown;
    modelMissing?: boolean;
  }>,
) {
  return {
    now,
    models: inheritedModels(),
    claude,
    verify: async () => ({ passed: true, summary: "ok" }),
    openDraftPr: async () => {
      throw new Error("no pr");
    },
    inspect: async (root: string) => ({
      ...(await inspectRepo(root)),
      openPrs: [],
      mergedPrs: [],
      livePids: [],
    }),
  };
}

test("inherited stages do not pin a model and a batch can override one stage", async () => {
  const repo = initRepo();
  const now = () => "2026-12-15T16:00:00.000Z";
  const calls: ClaudeRequest[] = [];
  const claude = async (call: ClaudeRequest) => {
    calls.push(call);
    const structured =
      call.role === "planner"
        ? { full: "1. Add a test.", overview: "Business objective: ship it." }
        : { findings: [] };
    return { ok: true, sessionId: call.sessionId, model: call.model, text: "ok", structured };
  };
  let state = propose(
    emptyProject({ projectId: "inherit", root: repo, baseBranch: "main", now: now() }),
    [{ id: "LIN-1", title: "Fix login", priority: 1, blockedBy: [], touches: ["a.ts"] }],
    { baseBranch: "main", existingBranches: ["main"], externalTouches: [] },
    now(),
    { ...inheritedModels(), plan_review: "sonnet" },
  );
  state = approveBatch(state, state.proposal?.id ?? "", now());
  state = await executeTick(state, deps(now, claude));
  state = await executeTick(state, deps(now, claude));
  expect(calls.map((call) => [call.role, call.model])).toEqual([
    ["planner", "inherit"],
    ["plan-reviewer", "sonnet"],
  ]);
  expect(state.tickets[0]?.stage).toBe("awaiting_approval");
});

test("a rejected model pauses that ticket and the next ticket still runs", async () => {
  const repo = initRepo();
  const now = () => "2026-12-15T16:00:00.000Z";
  const calls: ClaudeRequest[] = [];
  const claude = async (call: ClaudeRequest) => {
    calls.push(call);
    if (call.role === "plan-reviewer") {
      return {
        ok: false,
        modelMissing: true,
        sessionId: call.sessionId,
        model: call.model,
        text: "The model opus is not available on your deployment.",
      };
    }
    return {
      ok: true,
      sessionId: call.sessionId,
      model: call.model,
      text: "ok",
      structured: { full: "1. Add a test.", overview: "Business objective: keep going." },
    };
  };
  let state = propose(
    emptyProject({ projectId: "reject", root: repo, baseBranch: "main", now: now() }),
    [
      { id: "LIN-1", title: "Fix login", priority: 1, blockedBy: [], touches: ["a.ts"] },
      { id: "LIN-2", title: "Fix logout", priority: 2, blockedBy: [], touches: ["b.ts"] },
    ],
    { baseBranch: "main", existingBranches: ["main"], externalTouches: [] },
    now(),
    { ...inheritedModels(), plan_review: "opus" },
  );
  state = approveBatch(state, state.proposal?.id ?? "", now());
  const run = () =>
    executeTick(state, deps(now, claude)).then((next) => {
      state = next;
    });
  await run();
  await run();
  const blocked = state.tickets.find((ticket) => ticket.id === "LIN-1");
  expect(blocked?.stage).toBe("plan_review");
  expect(blocked?.paused).toBe(true);
  expect(blocked?.plans).toHaveLength(1);
  expect(blocked?.attention?.detail).toContain("Plan review");
  expect(blocked?.attention?.detail).toContain("opus");
  await run();
  expect(state.tickets.find((ticket) => ticket.id === "LIN-2")?.stage).toBe("plan_review");
  expect(state.tickets.find((ticket) => ticket.id === "LIN-1")?.stage).toBe("plan_review");
  expect(state.tickets.find((ticket) => ticket.id === "LIN-1")?.plans).toHaveLength(1);
  expect(calls.filter((call) => call.role === "planner").map((call) => call.model)).toEqual([
    "inherit",
    "inherit",
  ]);
});

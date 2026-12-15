import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { executeTick, type ClaudeRequest } from "./execute.ts";
import { approveBatch, propose } from "./propose.ts";
import { emptyProject } from "../../workflow/src/ticket.ts";
import { applyDecision } from "../../workflow/src/transition.ts";
import { inspectRepo } from "../../worktrees/src/worktrees.ts";

const env = {
  ...process.env,
  GIT_AUTHOR_NAME: "Factory Test",
  GIT_AUTHOR_EMAIL: "factory@example.com",
  GIT_COMMITTER_NAME: "Factory Test",
  GIT_COMMITTER_EMAIL: "factory@example.com",
};

function initRepo() {
  const repo = mkdtempSync(join(tmpdir(), "factory-life-"));
  execFileSync("git", ["init", "-b", "main"], { cwd: repo, env });
  writeFileSync(join(repo, "README.md"), "base\n");
  execFileSync("git", ["add", "README.md"], { cwd: repo, env });
  execFileSync("git", ["commit", "-m", "init"], { cwd: repo, env });
  return repo;
}

function harness(review: "ok" | "missing") {
  const calls: ClaudeRequest[] = [];
  let prs = 0;
  const merged: { branch: string; number: number; url: string }[] = [];
  const claude = async (call: ClaudeRequest) => {
    calls.push(call);
    const mode: string = call.permissionMode;
    if (mode === "bypassPermissions") throw new Error("permissions bypassed");
    if (call.role === "plan-reviewer" && call.model !== "opus")
      throw new Error("substituted model");
    if (review === "missing" && call.role === "plan-reviewer") {
      return {
        ok: false,
        modelMissing: true,
        sessionId: call.sessionId,
        model: call.model,
        text: "Unknown model",
      };
    }
    const structured =
      call.role === "planner"
        ? { full: "1. Add a test.\n2. Implement it.", overview: "Business objective: fix login." }
        : call.role === "plan-reviewer" || call.role === "code-reviewer"
          ? { findings: [] }
          : { summary: "implemented" };
    return { ok: true, sessionId: call.sessionId, model: call.model, text: "ok", structured };
  };
  return {
    calls,
    claude,
    merged,
    prCount: () => prs,
    countPr: () => {
      prs += 1;
    },
  };
}

test("an approved plan runs one fresh-review lifecycle on a disposable repo", async () => {
  const repo = initRepo();
  const clock = { n: Date.parse("2026-12-14T20:00:00.000Z") };
  const now = () => new Date((clock.n += 1000)).toISOString();
  const tool = harness("ok");
  let state = emptyProject({ projectId: "p1", root: repo, baseBranch: "main", now: now() });
  state = propose(
    state,
    [{ id: "LIN-1", title: "Fix login", priority: 1, blockedBy: [], touches: ["src/login.ts"] }],
    {
      baseBranch: "main",
      existingBranches: ["main"],
      externalTouches: [],
    },
    now(),
  );
  expect(state.tickets).toHaveLength(0);
  state = approveBatch(state, state.proposal?.id ?? "", now());
  expect(state.tickets[0]?.stage).toBe("planning");
  expect(state.tickets[0]?.branchPlan).toMatchObject({
    parentBranch: "main",
    childBranch: "factory/LIN-1",
    prBase: "main",
    approved: true,
  });

  const deps = {
    now,
    models: {
      discovery: "sonnet",
      planning: "sonnet",
      plan_review: "opus",
      implementation: "sonnet",
      code_review: "opus",
    },
    claude: tool.claude,
    verify: async () => ({ passed: true, summary: "pnpm test passed" }),
    openDraftPr: async (input: { cwd: string; base: string; head: string; title: string }) => {
      tool.countPr();
      expect(input.base).toBe("main");
      expect(input.head).toBe("factory/LIN-1");
      return { url: "https://example.test/12", number: 12 };
    },
    inspect: async (root: string) => ({
      ...(await inspectRepo(root)),
      openPrs: [],
      mergedPrs: tool.merged,
      livePids: [],
    }),
  };

  state = await executeTick(state, deps);
  state = await executeTick(state, deps);
  expect(state.tickets[0]?.stage).toBe("awaiting_approval");
  expect(state.tickets[0]?.plans[0]?.revision).toBe(1);
  const before = tool.calls.length;
  state = await executeTick(state, deps);
  expect(state.tickets[0]?.stage).toBe("awaiting_approval");
  expect(tool.calls).toHaveLength(before);
  state = applyDecision(state, "LIN-1", { type: "approve", revision: 1 }, now());
  state = await executeTick(state, deps);
  state = await executeTick(state, deps);
  state = await executeTick(state, deps);
  expect(state.tickets[0]?.stage).toBe("awaiting_verification");
  const ids = state.tickets[0]?.sessions.map((session) => session.id) ?? [];
  expect(new Set(ids).size).toBe(ids.length);
  expect(tool.calls.find((call) => call.role === "code-reviewer")?.model).toBe("opus");
  expect(tool.calls.find((call) => call.role === "implementer")?.model).toBe("sonnet");
  expect(tool.calls.find((call) => call.role === "implementer")?.sessionId).not.toBe(
    tool.calls.find((call) => call.role === "code-reviewer")?.sessionId,
  );
  state = applyDecision(state, "LIN-1", { type: "human_verify" }, now());
  state = await executeTick(state, deps);
  expect(state.tickets[0]?.stage).toBe("pr_monitoring");
  expect(tool.prCount()).toBe(1);
  tool.merged.push({ branch: "factory/LIN-1", number: 12, url: "https://example.test/12" });
  state = await executeTick(state, deps);
  expect(state.tickets[0]?.stage).toBe("merged");
  expect(tool.prCount()).toBe(1);
});

test("a missing review model is not replaced with the implement model", async () => {
  const repo = initRepo();
  const now = () => "2026-12-14T20:00:00.000Z";
  const tool = harness("missing");
  let state = propose(
    emptyProject({ projectId: "p2", root: repo, baseBranch: "main", now: now() }),
    [{ id: "LIN-1", title: "Fix login", priority: 1, blockedBy: [], touches: [] }],
    { baseBranch: "main", existingBranches: ["main"], externalTouches: [] },
    now(),
  );
  state = approveBatch(state, state.proposal?.id ?? "", now());
  const deps = {
    now,
    models: {
      discovery: "sonnet",
      planning: "sonnet",
      plan_review: "opus",
      implementation: "sonnet",
      code_review: "opus",
    },
    claude: tool.claude,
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
  state = await executeTick(state, deps);
  state = await executeTick(state, deps);
  expect(state.tickets[0]?.attention?.reason).toBe("model_unavailable");
  expect(tool.calls.filter((call) => call.role === "plan-reviewer")).toHaveLength(1);
  expect(tool.calls.some((call) => call.role === "plan-reviewer" && call.model === "sonnet")).toBe(
    false,
  );
});

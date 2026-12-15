import { expect, test } from "vitest";
import { runDoctor } from "./doctor.ts";

const base = {
  claudeVersion: async () => "2.1.347 (Claude Code)",
  ghAuth: async () => ({ ok: true, detail: "GitHub CLI is authenticated" }),
  linear: async () => ({ ok: false, detail: "Linear MCP is not connected" }),
  skillsInstalled: async () => true,
};

test("valid login plus a failed review-model probe is not ready", async () => {
  const report = await runDoctor({
    ...base,
    authStatus: async () => ({ ok: true, detail: "logged in" }),
    reviewModel: async () => ({
      ok: false,
      detail: "Review model opus is unavailable or not authorized.",
    }),
  });
  expect(report.ok).toBe(false);
  expect(report.checks.find((check) => check.name === "claude-auth")).toMatchObject({
    status: "pass",
    detail: "logged in",
  });
  expect(report.checks.find((check) => check.name === "review-model")?.status).toBe("fail");
  expect(report.checks.find((check) => check.name === "linear")?.status).toBe("warn");
});

test("a missing login fails the login check and a thrown probe does not escape", async () => {
  const report = await runDoctor({
    ...base,
    claudeVersion: async () => {
      throw new Error("claude missing");
    },
    authStatus: async () => {
      throw new Error("not logged in");
    },
    reviewModel: async () => {
      throw new Error("probe crashed");
    },
  });
  expect(report.ok).toBe(false);
  expect(report.checks.find((check) => check.name === "claude-version")?.status).toBe("fail");
  expect(report.checks.find((check) => check.name === "claude-auth")?.status).toBe("fail");
  expect(report.checks.find((check) => check.name === "review-model")?.status).toBe("fail");
});

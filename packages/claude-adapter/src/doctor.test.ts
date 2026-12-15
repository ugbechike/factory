import { expect, test } from "vitest";
import { runDoctor } from "./doctor.ts";

const base = {
  claudeVersion: async () => "2.1.347 (Claude Code)",
  authStatus: async () => ({ ok: true, detail: "logged in" }),
  ghAuth: async () => ({ ok: true, detail: "GitHub CLI is authenticated" }),
  linear: async () => ({ ok: true, detail: "Linear MCP is connected" }),
  skillsInstalled: async () => true,
  modelAccess: async () => ({ verified: false, ok: true, detail: "Model access is not verified." }),
};

test("routine doctor does not fail when model access was not checked", async () => {
  const report = await runDoctor(base);
  expect(report.ok).toBe(true);
  expect(report.checks.find((check) => check.name === "model-access")).toMatchObject({
    status: "warn",
    detail: "Model access is not verified.",
  });
  expect(report.checks.find((check) => check.name === "claude-auth")?.status).toBe("pass");
});

test("an explicit model-access failure still blocks readiness", async () => {
  const report = await runDoctor({
    ...base,
    modelAccess: async () => ({
      verified: true,
      ok: false,
      detail: "Model access probe was not authenticated.",
    }),
  });
  expect(report.ok).toBe(false);
  expect(report.checks.find((check) => check.name === "model-access")?.status).toBe("fail");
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
    modelAccess: async () => {
      throw new Error("probe crashed");
    },
  });
  expect(report.ok).toBe(false);
  expect(report.checks.find((check) => check.name === "claude-version")?.status).toBe("fail");
  expect(report.checks.find((check) => check.name === "claude-auth")?.status).toBe("fail");
  expect(report.checks.find((check) => check.name === "model-access")?.status).toBe("fail");
});

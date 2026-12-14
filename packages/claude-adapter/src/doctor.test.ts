import { expect, test } from "vitest";
import { runDoctor } from "./doctor.ts";

test("doctor fails closed when Claude auth is expired and does not invent Linear", async () => {
  const report = await runDoctor({
    claudeVersion: async () => "2.1.187 (Claude Code)",
    authStatus: async () => '{"loggedIn":true}',
    probe: async () => ({ ok: false, authExpired: true, modelMissing: false, sessionId: "s" }),
    ghAuth: async () => ({ ok: false, detail: "invalid token" }),
    linearConfigured: async () => false,
    skillsInstalled: async () => true,
  });
  expect(report.ok).toBe(false);
  expect(report.checks.find((check) => check.name === "claude-auth")?.status).toBe("fail");
  expect(report.checks.find((check) => check.name === "claude-version")?.detail).toContain("2.1.187");
  expect(report.checks.find((check) => check.name === "linear")?.status).toBe("warn");
  expect(report.checks.find((check) => check.name === "github")?.status).toBe("warn");
});

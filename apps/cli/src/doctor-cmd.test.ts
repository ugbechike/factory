import { expect, test } from "vitest";
import { doctorCommand, type CommandRunner } from "./doctor-cmd.ts";

const login = JSON.stringify({
  loggedIn: true,
  email: "person@example.com",
  apiKeySource: "sk-ant-secret",
});
const mcp = [
  "linear: https://mcp.linear.app/mcp (HTTP) - ✔ Connected",
  "Slack: https://mcp.slack.com/mcp (HTTP) - ! Needs authentication",
].join("\n");

function fixture(probe: () => Promise<{ stdout: string; stderr: string }>): {
  run: CommandRunner;
  calls: string[][];
} {
  const calls: string[][] = [];
  const run: CommandRunner = async (command, args) => {
    calls.push([command, ...args]);
    if (command === "claude" && args[0] === "--version")
      return { stdout: "2.1.347 (Claude Code)\n", stderr: "" };
    if (command === "claude" && args[0] === "auth") return { stdout: `${login}\n`, stderr: "" };
    if (command === "claude" && args[0] === "mcp") return { stdout: mcp, stderr: "" };
    if (command === "claude" && args[0] === "--print") return probe();
    if (command === "gh") return { stdout: "Logged in. Token: gho_secret\n", stderr: "" };
    throw new Error(`unexpected ${command}`);
  };
  return { run, calls };
}

test("a failed review-model probe stays not ready when login and Linear are fine", async () => {
  const failed = JSON.stringify({
    is_error: true,
    api_error_status: 403,
    result: "The model opus is not available on your deployment.",
  });
  const { run, calls } = fixture(async () => {
    throw Object.assign(new Error("Command failed"), { code: 1, stdout: failed, stderr: "" });
  });
  const report = await doctorCommand({
    run,
    config: { reviewModel: "opus" },
    log() {},
    skillsInstalled: async () => true,
  });
  expect(report.ok).toBe(false);
  expect(report.checks.find((check) => check.name === "claude-auth")).toMatchObject({
    status: "pass",
    detail: "logged in",
  });
  expect(report.checks.find((check) => check.name === "review-model")).toMatchObject({
    status: "fail",
    detail: "Review model opus is unavailable or not authorized.",
  });
  expect(report.checks.find((check) => check.name === "linear")).toMatchObject({
    status: "pass",
    detail: "Linear MCP is connected",
  });
  const printed = calls.filter((call) => call[1] === "--print");
  expect(printed).toEqual([
    [
      "claude",
      "--print",
      "--output-format",
      "json",
      "--model",
      "opus",
      "--permission-mode",
      "plan",
      "--tools",
      "",
      "--max-budget-usd",
      "0.05",
      "Reply with the single word ready",
    ],
  ]);
  const details = report.checks.map((check) => check.detail).join("\n");
  expect(details).not.toContain("person@example.com");
  expect(details).not.toContain("sk-ant");
  expect(details).not.toContain("gho_secret");
});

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

function fixture(): { run: CommandRunner; calls: string[][] } {
  const calls: string[][] = [];
  const run: CommandRunner = async (command, args) => {
    calls.push([command, ...args]);
    if (command === "claude" && args[0] === "--version")
      return { stdout: "2.1.347 (Claude Code)\n", stderr: "" };
    if (command === "claude" && args[0] === "auth") return { stdout: `${login}\n`, stderr: "" };
    if (command === "claude" && args[0] === "mcp") return { stdout: mcp, stderr: "" };
    if (command === "gh") return { stdout: "Logged in. Token: gho_secret\n", stderr: "" };
    if (command === "claude" && args[0] === "--print") {
      return { stdout: JSON.stringify({ is_error: false, result: "ready" }), stderr: "" };
    }
    throw new Error(`unexpected ${command} ${args.join(" ")}`);
  };
  return { run, calls };
}

test("routine doctor checks login and connectors without inference or a spending cap", async () => {
  const { run, calls } = fixture();
  const report = await doctorCommand({ run, log() {}, skillsInstalled: async () => true });
  expect(report.ok).toBe(true);
  expect(report.checks.find((check) => check.name === "model-access")).toMatchObject({
    status: "warn",
    detail: "Model access is not verified.",
  });
  expect(calls.some((call) => call.includes("--print") || call.includes("--max-budget-usd"))).toBe(
    false,
  );
  const details = report.checks.map((check) => check.detail).join("\n");
  expect(details).not.toContain("person@example.com");
  expect(details).not.toContain("sk-ant");
  expect(details).not.toContain("gho_secret");
});

test("an explicit model check runs without pinning a model or a budget", async () => {
  const { run, calls } = fixture();
  const report = await doctorCommand({
    run,
    checkModels: true,
    log() {},
    skillsInstalled: async () => true,
  });
  expect(report.checks.find((check) => check.name === "model-access")?.status).toBe("pass");
  const printed = calls.filter((call) => call[1] === "--print");
  expect(printed).toHaveLength(1);
  expect(printed[0]?.join(" ")).not.toContain("--model");
  expect(printed[0]?.join(" ")).not.toContain("--max-budget-usd");
  expect(report.ok).toBe(true);
});

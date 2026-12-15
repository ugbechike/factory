import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  readClaudeLogin,
  readReviewProbe,
  runDoctor,
  type CommandOutput,
  type DoctorCheck,
} from "@factory/claude-adapter";
import { readLinearMcp } from "./mcp-linear.ts";

const defaultRun = promisify(execFile);

export type CommandRunner = (
  command: string,
  args: string[],
  options?: { timeout?: number },
) => Promise<{ stdout: string; stderr: string }>;

type DoctorIo = {
  run?: CommandRunner;
  checkModels?: boolean;
  log?: (line: string) => void;
  skillsInstalled?: () => Promise<boolean>;
};

export async function doctorCommand(
  io: DoctorIo = {},
): Promise<{ ok: boolean; checks: DoctorCheck[] }> {
  const run =
    io.run ??
    ((command, args, options) => defaultRun(command, args, { encoding: "utf8", ...options }));
  const log = io.log ?? ((line: string) => console.log(line));
  const report = await runDoctor({
    claudeVersion: async () => {
      const result = await capture(run, "claude", ["--version"]);
      return result.failed ? "" : (result.stdout ?? "").trim();
    },
    authStatus: async () => readClaudeLogin(await capture(run, "claude", ["auth", "status"])),
    modelAccess: async () =>
      io.checkModels
        ? liveModelAccess(run)
        : { verified: false, ok: true, detail: "Model access is not verified." },
    ghAuth: async () => github(await capture(run, "gh", ["auth", "status"])),
    linear: async () => linear(await capture(run, "claude", ["mcp", "list"])),
    skillsInstalled: io.skillsInstalled ?? defaultSkills,
  });
  for (const check of report.checks)
    log(`${check.status.toUpperCase()} ${check.name}: ${check.detail}`);
  log(report.ok ? "factory doctor: ready" : "factory doctor: not ready");
  process.exitCode = report.ok ? 0 : 1;
  return report;
}

async function liveModelAccess(run: CommandRunner) {
  const result = await capture(
    run,
    "claude",
    [
      "--print",
      "--output-format",
      "json",
      "--permission-mode",
      "plan",
      "--tools",
      "",
      "Reply with the single word ready",
    ],
    60_000,
  );
  const probe = readReviewProbe("inherit", result);
  return {
    verified: true,
    ok: probe.ok,
    detail: probe.ok ? "Model access probe succeeded." : probe.detail,
  };
}

async function capture(
  run: CommandRunner,
  command: string,
  args: string[],
  timeout?: number,
): Promise<CommandOutput> {
  try {
    const result = await run(command, args, timeout ? { timeout } : undefined);
    return {
      stdout: result.stdout ?? "",
      stderr: result.stderr ?? "",
      failed: false,
      code: 0,
      timedOut: false,
    };
  } catch (error) {
    const failed = error as CommandOutput & { message?: string; killed?: boolean };
    const message = failed.message ?? "";
    return {
      stdout: failed.stdout ?? "",
      stderr: failed.stderr ?? "",
      failed: true,
      code: failed.code ?? null,
      signal: failed.signal ?? null,
      timedOut:
        failed.killed === true ||
        failed.code === "ETIMEDOUT" ||
        /timed out|ETIMEDOUT/i.test(message),
    };
  }
}

function github(result: CommandOutput): { ok: boolean; detail: string } {
  const ok = !result.failed && !/invalid/i.test(`${result.stdout ?? ""}\n${result.stderr ?? ""}`);
  return { ok, detail: ok ? "GitHub CLI is authenticated" : "GitHub CLI is not authenticated" };
}

function linear(result: CommandOutput): { ok: boolean; detail: string } {
  if (!(result.stdout ?? "").trim())
    return { ok: false, detail: "Linear MCP status could not be read." };
  const status = readLinearMcp(result.stdout ?? "");
  return { ok: status.connected, detail: status.detail };
}

function defaultSkills(): Promise<boolean> {
  const root = process.env.FACTORY_CLAUDE_DIR ?? join(homedir(), ".claude");
  return Promise.resolve(existsSync(join(root, "skills", "factory", "SKILL.md")));
}

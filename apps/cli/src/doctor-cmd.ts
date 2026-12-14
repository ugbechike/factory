import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { runDoctor } from "@factory/claude-adapter";
import { loadConfig } from "@factory/persistence";

const exec = promisify(execFile);

export async function doctorCommand() {
  const config = loadConfig();
  const report = await runDoctor({
    claudeVersion: async () => (await exec("claude", ["--version"])).stdout.trim(),
    authStatus: async () => (await exec("claude", ["auth", "status"])).stdout,
    probe: () => probe(config.reviewModel),
    ghAuth: async () => {
      try {
        const { stdout } = await exec("gh", ["auth", "status"]);
        return { ok: !stdout.includes("invalid"), detail: stdout.trim() };
      } catch (error) {
        const failed = error as { stderr?: string };
        return { ok: false, detail: failed.stderr || "gh auth status failed" };
      }
    },
    linearConfigured: async () => {
      try {
        const { stdout } = await exec("claude", ["mcp", "list"]);
        return /linear/i.test(stdout) && !/needs authentication/i.test(stdout);
      } catch {
        return false;
      }
    },
    skillsInstalled: async () => existsSync(join(process.env.FACTORY_CLAUDE_DIR ?? join(homedir(), ".claude"), "skills", "factory", "SKILL.md")),
  });
  for (const check of report.checks) console.log(`${check.status.toUpperCase()} ${check.name}: ${check.detail}`);
  console.log(report.ok ? "factory doctor: ready" : "factory doctor: not ready");
  process.exitCode = report.ok ? 0 : 1;
}

async function probe(model: string) {
  try {
    const { stdout } = await exec("claude", ["--print", "--output-format", "json", "--model", model, "--permission-mode", "plan", "--tools", "", "--max-budget-usd", "0.05", "Reply with the single word ready"], { timeout: 60_000 });
    return parseProbe(stdout);
  } catch (error) {
    const failed = error as { stdout?: string };
    if (failed.stdout?.trim().startsWith("{")) return parseProbe(failed.stdout);
    return { ok: false, authExpired: false, modelMissing: false, sessionId: "" };
  }
}

function parseProbe(stdout: string) {
  const parsed = JSON.parse(stdout) as { is_error?: boolean; api_error_status?: number; result?: string; session_id?: string };
  const text = parsed.result ?? "";
  return {
    ok: parsed.is_error !== true,
    authExpired: parsed.api_error_status === 401 || /authenticate/i.test(text),
    modelMissing: /unknown model|invalid model/i.test(text),
    sessionId: parsed.session_id ?? "",
  };
}

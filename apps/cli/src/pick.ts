import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { buildClaudeArgs, parseClaudeOutput } from "@factory/claude-adapter";
import {
  applyModelOverrides,
  discoveryPrompt,
  discoverySchema,
  modelsFromConfig,
  propose,
  readDiscovery,
} from "@factory/coordinator";
import type { StageModels } from "@factory/contracts";
import { loadConfig } from "@factory/persistence";
import { changedFiles, listBranches } from "@factory/worktrees";
import { openProject, updateProject } from "./project.ts";

const exec = promisify(execFile);

export async function pickCommand(count: number, overrides: Partial<StageModels> = {}) {
  const project = await openProject();
  const models = applyModelOverrides(modelsFromConfig(loadConfig(project.home)), overrides);
  const sessionId = randomUUID();
  const args = buildClaudeArgs({
    prompt: discoveryPrompt(count),
    model: models.discovery,
    sessionId,
    permissionMode: "plan",
    tools: ["Read"],
    jsonSchema: discoverySchema,
  });
  let stdout = "";
  try {
    stdout = (
      await exec("claude", args, { cwd: project.root, maxBuffer: 10_000_000, timeout: 180_000 })
    ).stdout;
  } catch (error) {
    const failed = error as { stdout?: string; stderr?: string };
    stdout = failed.stdout ?? "";
    if (!stdout.trim().startsWith("{")) {
      console.log(failed.stderr || "Discovery failed before Claude returned a result.");
      process.exitCode = 1;
      return;
    }
  }
  const parsed = parseClaudeOutput(stdout);
  if (!parsed.ok) {
    console.log(
      parsed.authExpired ? "Claude authentication expired. Run: claude auth login" : parsed.text,
    );
    process.exitCode = 1;
    return;
  }
  const discovery = readDiscovery(parsed.structured ?? safeJson(parsed.text));
  if (!discovery.available) {
    console.log(
      discovery.reason ||
        "No assigned tickets were returned. Linear MCP is not connected in this Claude profile.",
    );
    return;
  }
  const branches = await listBranches(project.root);
  const externalTouches: { branch: string; files: string[] }[] = [];
  for (const branch of branches.filter((branch) => branch !== project.state.baseBranch)) {
    externalTouches.push({
      branch,
      files: await changedFiles(project.root, project.state.baseBranch, branch),
    });
  }
  const base = project.state.baseBranch;
  const state = await updateProject(project.file, (latest) =>
    propose(
      latest,
      discovery.tickets.slice(0, count),
      { baseBranch: base, existingBranches: branches, externalTouches },
      new Date().toISOString(),
      models,
    ),
  );
  printModels(models);
  printProposal(state.proposal?.items ?? [], state.proposal?.order ?? []);
  console.log("Nothing was branched. Approve with: factory approve-batch");
}

function printModels(models: StageModels) {
  console.log(
    `Models: discovery ${models.discovery}, planning ${models.planning}, plan review ${models.plan_review}, implementation ${models.implementation}, code review ${models.code_review}`,
  );
}

function printProposal(
  items: {
    id: string;
    kind: string;
    reason: string;
    parentBranch: string;
    childBranch: string;
    prBase: string;
    dispatch: boolean;
  }[],
  order: string[],
) {
  console.log(`Proposed order: ${order.join(", ") || "(none)"}`);
  for (const item of items) {
    console.log(`${item.id} ${item.kind} dispatch=${item.dispatch}`);
    console.log(
      `  parent ${item.parentBranch} -> child ${item.childBranch} -> pr base ${item.prBase}`,
    );
    console.log(`  ${item.reason}`);
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

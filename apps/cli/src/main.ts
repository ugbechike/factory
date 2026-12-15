import type { ModelStage, StageModels } from "@factory/contracts";
import { approveBatch } from "@factory/coordinator";
import { applyDecision } from "@factory/workflow";
import { execFile } from "node:child_process";
import { doctorCommand } from "./doctor-cmd.ts";
import { pickCommand } from "./pick.ts";
import { openProject, updateProject } from "./project.ts";
import { dashboardUrl, readServer, startService, stopService } from "./service.ts";

const [command, ...rest] = process.argv.slice(2);

if (!command || command === "help" || command === "--help") {
  console.log(
    "factory doctor [--check-models] | start | status | stop | dashboard | pick [--model stage=model] | approve-batch | approve | verify | revise | pause | resume | retry-model",
  );
  process.exit(0);
}

await run(command, rest);

async function run(name: string, args: string[]) {
  if (name === "doctor") return doctorCommand({ checkModels: args.includes("--check-models") });
  if (name === "start") {
    const running = startService();
    console.log(`factory listening on http://127.0.0.1:${running.port} pid ${running.pid}`);
    return;
  }
  if (name === "stop") {
    console.log(stopService() ? "factory stopped" : "factory was not running");
    return;
  }
  if (name === "status") return status();
  if (name === "dashboard") {
    const url = dashboardUrl();
    console.log(url);
    execFile("open", [url], () => undefined);
    return;
  }
  if (name === "pick") return pickCommand(numberFlag(args, "--count") ?? 5, modelFlags(args));
  if (name === "approve-batch") return batch();
  if (name === "approve")
    return decide(args[0] ?? "", {
      type: "approve",
      revision: numberFlag(args, "--revision") ?? 0,
    });
  if (name === "verify") return decide(args[0] ?? "", { type: "human_verify" });
  if (name === "pause") return decide(args[0] ?? "", { type: "pause" });
  if (name === "resume") return decide(args[0] ?? "", { type: "resume" });
  if (name === "revise")
    return decide(args[0] ?? "", {
      type: "request_revision",
      note: stringFlag(args, "--note") ?? "",
    });
  if (name === "retry-model") return retryModel(args);
  console.log(`unknown command ${name}`);
  process.exitCode = 1;
}

async function status() {
  const server = readServer();
  console.log(server?.alive ? `server pid ${server.pid} port ${server.port}` : "server stopped");
  const project = await openProject();
  for (const ticket of project.state.tickets) {
    const attention = ticket.attention ? ` attention=${ticket.attention.reason}` : "";
    console.log(`${ticket.id} ${ticket.stage}${ticket.paused ? " paused" : ""}${attention}`);
  }
  if (project.state.proposal && !project.state.proposal.approved)
    console.log(`proposal ${project.state.proposal.id} awaiting approval`);
}

async function batch() {
  const project = await openProject();
  const next = await updateProject(project.file, (state) => {
    const id = state.proposal?.id;
    if (!id) throw new Error("no proposal");
    return approveBatch(state, id, new Date().toISOString());
  });
  console.log(`approved ${next.proposal?.id ?? "batch"}`);
}

async function decide(id: string, event: Parameters<typeof applyDecision>[2]) {
  const project = await openProject();
  const next = await updateProject(project.file, (state) =>
    applyDecision(state, id, event, new Date().toISOString()),
  );
  console.log(`${id} ${next.tickets.find((ticket) => ticket.id === id)?.stage}`);
}

const STAGES = new Set<ModelStage>([
  "discovery",
  "planning",
  "plan_review",
  "implementation",
  "code_review",
]);

async function retryModel(args: string[]) {
  const id = args[0] ?? "";
  const stage = stringFlag(args, "--stage");
  const model = stringFlag(args, "--model");
  if (!id || !stage || !model || !STAGES.has(stage as ModelStage))
    throw new Error("factory retry-model <id> --stage <stage> --model <model>");
  const project = await openProject();
  const next = await updateProject(project.file, (state) =>
    applyDecision(
      state,
      id,
      { type: "replace_model", stage: stage as ModelStage, model },
      new Date().toISOString(),
    ),
  );
  console.log(`${id} ${next.tickets.find((ticket) => ticket.id === id)?.stage} model ${model}`);
}

function modelFlags(args: string[]): Partial<StageModels> {
  const overrides: Partial<StageModels> = {};
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] !== "--model") continue;
    const [stage, model] = (args[index + 1] ?? "").split("=");
    if (!model || !STAGES.has(stage as ModelStage)) throw new Error("use --model <stage>=<model>");
    overrides[stage as ModelStage] = model;
    index += 1;
  }
  return overrides;
}

function numberFlag(args: string[], flag: string): number | undefined {
  const index = args.indexOf(flag);
  const value = index >= 0 ? args[index + 1] : undefined;
  return value ? Number(value) : undefined;
}

function stringFlag(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

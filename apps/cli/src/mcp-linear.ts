export type LinearMcp = { connected: boolean; detail: string };

type Status = "connected" | "disabled" | "failed" | "needs_auth";

export function readLinearMcp(output: string): LinearMcp {
  const statuses = output
    .split("\n")
    .map(linearStatus)
    .filter((status) => status !== undefined);
  if (statuses.includes("connected")) return { connected: true, detail: "Linear MCP is connected" };
  const status = statuses[0];
  if (status === "disabled") return { connected: false, detail: "Linear MCP is disabled" };
  if (status === "needs_auth")
    return { connected: false, detail: "Linear MCP needs authentication" };
  if (status === "failed") return { connected: false, detail: "Linear MCP failed" };
  return { connected: false, detail: "Linear MCP is not connected" };
}

function linearStatus(line: string): Status | undefined {
  const match = /^(?<name>.+?):\s+\S+\s+\([^)]+\)\s+-\s+(?<status>.+)$/.exec(line.trim());
  const name = match?.groups?.name?.trim().toLowerCase().replace(/\s+/g, " ");
  const status = match?.groups?.status;
  if (!name || !status || (name !== "linear" && name !== "claude.ai linear")) return undefined;
  return classify(status);
}

function classify(status: string): Status {
  const text = status
    .replace(/[✔✓✗!×•·]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (/needs authentication/.test(text)) return "needs_auth";
  if (/\bdisabled\b|not enabled/.test(text)) return "disabled";
  if (/fail|connection error|\berror\b/.test(text)) return "failed";
  if (text === "connected") return "connected";
  return "failed";
}

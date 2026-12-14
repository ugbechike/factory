export type ClaudeArgInput = {
  prompt: string;
  model: string;
  sessionId: string;
  permissionMode: "plan" | "acceptEdits" | "default" | "bypassPermissions";
  tools: string[];
  jsonSchema?: object;
};

export function buildClaudeArgs(input: ClaudeArgInput): string[] {
  if (input.permissionMode === "bypassPermissions") {
    throw new Error("refusing to disable permission checks");
  }
  const args = [
    "--print",
    "--output-format",
    "json",
    "--model",
    input.model,
    "--session-id",
    input.sessionId,
    "--permission-mode",
    input.permissionMode,
    "--tools",
    input.tools.join(","),
  ];
  if (input.jsonSchema) args.push("--json-schema", JSON.stringify(input.jsonSchema));
  args.push(input.prompt);
  return args;
}

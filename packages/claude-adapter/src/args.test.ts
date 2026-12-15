import { expect, test } from "vitest";
import { buildClaudeArgs } from "./args.ts";

const session = "11111111-1111-4111-8111-111111111111";

test("print-mode args keep permissions and pin the model and session", () => {
  const args = buildClaudeArgs({
    prompt: "Review the plan.",
    model: "opus",
    sessionId: session,
    permissionMode: "plan",
    tools: ["Read", "Grep", "Glob"],
    jsonSchema: { type: "object" },
  });
  expect(args).toContain("--print");
  expect(args).toContain("--output-format");
  expect(args).toContain("json");
  expect(args).toContain("--model");
  expect(args[args.indexOf("--model") + 1]).toBe("opus");
  expect(args).toContain("--session-id");
  expect(args).toContain(session);
  expect(args).toContain("--permission-mode");
  expect(args[args.indexOf("--permission-mode") + 1]).toBe("plan");
  expect(args.join(" ")).not.toMatch(
    /dangerously-skip-permissions|bypassPermissions|fallback-model/,
  );
  expect(args).toContain("--json-schema");
});

test("an inherited model omits --model and any spending cap", () => {
  const args = buildClaudeArgs({
    prompt: "Plan the ticket.",
    model: "inherit",
    sessionId: session,
    permissionMode: "plan",
    tools: ["Read"],
  });
  expect(args).not.toContain("--model");
  expect(args).not.toContain("--max-budget-usd");
  expect(args.join(" ")).not.toMatch(
    /dangerously-skip-permissions|bypassPermissions|fallback-model/,
  );
});

test("bypass permissions is rejected before spawn", () => {
  expect(() =>
    buildClaudeArgs({
      prompt: "nope",
      model: "sonnet",
      sessionId: session,
      permissionMode: "bypassPermissions",
      tools: [],
    }),
  ).toThrow(/permission/i);
});

import { expect, test } from "vitest";
import { parseClaudeOutput } from "./parse.ts";

test("an expired oauth result is not a successful agent run", () => {
  const parsed = parseClaudeOutput(
    JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: true,
      api_error_status: 401,
      result: "Failed to authenticate. API Error: 401 OAuth access token has expired.",
      session_id: "85792ae5-da11-4cc7-9470-8d505cfa9cbd",
    }),
  );
  expect(parsed.ok).toBe(false);
  expect(parsed.authExpired).toBe(true);
  expect(parsed.sessionId).toBe("85792ae5-da11-4cc7-9470-8d505cfa9cbd");
});

test("structured output is preserved", () => {
  const parsed = parseClaudeOutput(
    JSON.stringify({
      type: "result",
      is_error: false,
      result: "done",
      session_id: "abc",
      structured_output: { overview: "Short", full: "Longer plan" },
    }),
  );
  expect(parsed.ok).toBe(true);
  expect(parsed.structured).toEqual({ overview: "Short", full: "Longer plan" });
});

test("an unknown model is reported and not treated as success", () => {
  const parsed = parseClaudeOutput(
    JSON.stringify({
      type: "result",
      is_error: true,
      result: "Unknown model: claude-missing",
      session_id: "abc",
    }),
  );
  expect(parsed.ok).toBe(false);
  expect(parsed.modelMissing).toBe(true);
  const rejected = parseClaudeOutput(
    JSON.stringify({
      type: "result",
      is_error: true,
      result: "The model opus is not available on your deployment.",
      session_id: "abc",
    }),
  );
  expect(rejected.modelMissing).toBe(true);
  expect(rejected.ok).toBe(false);
});

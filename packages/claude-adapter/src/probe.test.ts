import { expect, test } from "vitest";
import { readClaudeLogin, readReviewProbe } from "./probe.ts";

test("login uses auth status and does not repeat account secrets", () => {
  const loggedIn = readClaudeLogin({
    stdout: JSON.stringify({
      loggedIn: true,
      email: "person@example.com",
      apiKeySource: "sk-ant-secret",
    }),
  });
  expect(loggedIn).toEqual({ ok: true, detail: "logged in" });
  expect(loggedIn.detail).not.toContain("person@example.com");
  expect(loggedIn.detail).not.toContain("sk-ant");

  expect(readClaudeLogin({ stdout: JSON.stringify({ loggedIn: false }) })).toEqual({
    ok: false,
    detail: "Not logged in. Run claude auth login.",
  });
  expect(
    readClaudeLogin({
      failed: true,
      stderr: "Not logged in. Run claude auth login to authenticate.",
    }),
  ).toEqual({
    ok: false,
    detail: "Not logged in. Run claude auth login.",
  });
  expect(readClaudeLogin({ failed: true, stderr: "token gho_secret exploded" }).detail).toBe(
    "Claude auth status failed.",
  );
});

test("the review probe distinguishes timeout, budget, model access, auth, and malformed output", () => {
  expect(readReviewProbe("opus", { timedOut: true })).toEqual({
    ok: false,
    detail: "Review model opus probe timed out.",
  });
  expect(
    readReviewProbe("opus", {
      stdout: JSON.stringify({
        is_error: true,
        subtype: "error_max_budget_usd",
        result: "Exceeded USD budget (0.05)",
      }),
    }),
  ).toEqual({
    ok: false,
    detail: "Review model opus probe exhausted its budget.",
  });
  expect(
    readReviewProbe("opus", {
      failed: true,
      stdout: JSON.stringify({
        is_error: true,
        api_error_status: 403,
        result: "The model opus is not available on your deployment.",
      }),
    }),
  ).toEqual({
    ok: false,
    detail: "Review model opus is unavailable or not authorized.",
  });
  expect(
    readReviewProbe("opus", {
      failed: true,
      stdout: JSON.stringify({
        is_error: true,
        api_error_status: 401,
        result: "Failed to authenticate. API Error: 401",
      }),
    }),
  ).toEqual({
    ok: false,
    detail: "Review model opus probe was not authenticated.",
  });
  expect(readReviewProbe("opus", { stdout: "ready" })).toEqual({
    ok: false,
    detail: "Review model opus probe returned malformed output.",
  });
});

test("a clean review probe succeeds without reading a second model", () => {
  expect(
    readReviewProbe("opus", {
      stdout: JSON.stringify({ is_error: false, subtype: "success", result: "ready" }),
    }),
  ).toEqual({
    ok: true,
    detail: "Review model opus probe succeeded.",
  });
});

test("an unknown probe failure is sanitized", () => {
  const result = readReviewProbe("opus", {
    failed: true,
    code: 1,
    stdout: JSON.stringify({
      is_error: true,
      api_error_status: 500,
      result: "broke sk-ant-secretvalue",
    }),
  });
  expect(result.ok).toBe(false);
  expect(result.detail).toContain("opus");
  expect(result.detail).toContain("500");
  expect(result.detail).not.toContain("sk-ant");
  expect(result.detail).not.toContain("broke");
});

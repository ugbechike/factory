import { expect, test } from "vitest";
import { discoveryPrompt } from "./discover.ts";

test("ticket discovery stays read-only", () => {
  const prompt = discoveryPrompt(5);
  expect(prompt).toContain("5");
  expect(prompt).toMatch(/read-only/i);
  expect(prompt).toMatch(/do not (post|comment|update|create|edit)/i);
});

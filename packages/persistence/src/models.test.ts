import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadConfig } from "./home.ts";

test("config keeps an explicit model and does not invent one when it is absent", () => {
  const home = mkdtempSync(join(tmpdir(), "factory-config-"));
  expect(loadConfig(home).implementModel).toBeUndefined();
  expect(loadConfig(home).reviewModel).toBeUndefined();
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({ implementModel: "sonnet", reviewModel: "opus", port: 4317 }),
  );
  expect(loadConfig(home)).toMatchObject({
    implementModel: "sonnet",
    reviewModel: "opus",
    port: 4317,
  });
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({ port: 4400, models: { plan_review: "sonnet" } }),
  );
  expect(loadConfig(home).implementModel).toBeUndefined();
  expect(loadConfig(home).models).toEqual({ plan_review: "sonnet" });
  expect(loadConfig(home).port).toBe(4400);
});

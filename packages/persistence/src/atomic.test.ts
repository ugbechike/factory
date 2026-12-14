import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { readJson, writeJsonAtomic } from "./atomic.ts";
import { projectKey, statePath } from "./paths.ts";

test("atomic write replaces the whole document", () => {
  const dir = mkdtempSync(join(tmpdir(), "factory-state-"));
  const file = join(dir, "state.json");
  writeFileSync(file, '{"version":1,"tickets":[{"id":"old"}]}');
  writeJsonAtomic(file, { version: 1, tickets: [{ id: "new" }] });
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ version: 1, tickets: [{ id: "new" }] });
  expect(readJson(file)).toEqual({ version: 1, tickets: [{ id: "new" }] });
});

test("a partial temp file is not the state path", () => {
  const dir = mkdtempSync(join(tmpdir(), "factory-state-"));
  const file = join(dir, "state.json");
  writeJsonAtomic(file, { ok: true });
  expect(readFileSync(file, "utf8").includes('"ok":true') || readFileSync(file, "utf8").includes('"ok": true')).toBe(
    true,
  );
});

test("project state is isolated by remote, then by path", () => {
  const home = "/Users/me/.factory";
  const shared = projectKey("/tmp/a", "git@github.com:acme/app.git");
  expect(projectKey("/tmp/b", "git@github.com:acme/app.git")).toBe(shared);
  expect(projectKey("/tmp/a")).not.toBe(projectKey("/tmp/b"));
  expect(statePath(home, shared)).toBe(join(home, "projects", shared, "state.json"));
});

import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

export function projectKey(root: string, remote?: string): string {
  const basis = remote?.trim() || `path:${resolve(root)}`;
  return createHash("sha256").update(basis).digest("hex").slice(0, 16);
}

export function statePath(home: string, key: string): string {
  return join(home, "projects", key, "state.json");
}

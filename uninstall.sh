#!/usr/bin/env bash
set -euo pipefail

export FACTORY_HOME="${FACTORY_HOME:-$HOME/.factory}"
MANIFEST="$FACTORY_HOME/install-manifest.json"
if [[ ! -f "$MANIFEST" ]]; then
  echo "No factory install manifest at $MANIFEST"
  exit 0
fi

node --input-type=module <<'EOF'
import { existsSync, lstatSync, readFileSync, rmSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const manifestPath = join(process.env.FACTORY_HOME, "install-manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
for (const target of manifest.paths ?? []) {
  if (!existsSync(target)) continue;
  const stat = lstatSync(target);
  if (stat.isSymbolicLink()) {
    unlinkSync(target);
    continue;
  }
  if (stat.isDirectory()) {
    if (!existsSync(join(target, ".factory-owned"))) continue;
    rmSync(target, { recursive: true });
    continue;
  }
  if (target.endsWith(".md") && readFileSync(target, "utf8").includes("name: factory-")) unlinkSync(target);
}
EOF

if [[ "${1:-}" == "--purge" ]]; then
  rm -rf "$FACTORY_HOME"
  echo "Removed factory state and the install manifest."
else
  rm -f "$MANIFEST"
  echo "Removed factory-owned skills, agents, and the bin link. Project state remains in $FACTORY_HOME."
fi

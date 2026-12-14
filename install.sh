#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
export FACTORY_ROOT="$ROOT"
export FACTORY_CLAUDE_DIR="${FACTORY_CLAUDE_DIR:-$HOME/.claude}"
export FACTORY_BIN_DIR="${FACTORY_BIN_DIR:-$HOME/.local/bin}"
export FACTORY_HOME="${FACTORY_HOME:-$HOME/.factory}"

mkdir -p "$FACTORY_HOME" "$FACTORY_BIN_DIR" "$FACTORY_CLAUDE_DIR/skills" "$FACTORY_CLAUDE_DIR/agents"
cd "$ROOT"
pnpm install --frozen-lockfile
pnpm build
chmod +x "$ROOT/dist/factory.js"
ln -sfn "$ROOT/dist/factory.js" "$FACTORY_BIN_DIR/factory"

node --input-type=module <<'EOF'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.env.FACTORY_ROOT;
const claude = process.env.FACTORY_CLAUDE_DIR;
const bin = process.env.FACTORY_BIN_DIR;
const home = process.env.FACTORY_HOME;
const manifestPath = join(home, "install-manifest.json");
const previous = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : { paths: [] };
const owned = new Set(previous.paths ?? []);
const paths = [join(bin, "factory")];
const skills = ["factory", "factory-triage", "factory-dependencies", "factory-plan", "factory-plan-review", "factory-present-plan", "factory-tdd", "factory-debug", "factory-codebase-design", "factory-standards-review", "factory-pr", "factory-retro"];

for (const name of skills) {
  const destination = join(claude, "skills", name);
  const marker = join(destination, ".factory-owned");
  if (existsSync(destination) && !existsSync(marker) && !owned.has(destination)) {
    console.log("skip existing " + destination);
    continue;
  }
  mkdirSync(destination, { recursive: true });
  cpSync(join(root, "skills", name), destination, { recursive: true });
  writeFileSync(marker, "factory\n");
  paths.push(destination);
}

for (const name of ["factory-plan-reviewer.md", "factory-code-reviewer.md", "factory-implementer.md"]) {
  const destination = join(claude, "agents", name);
  if (existsSync(destination) && !owned.has(destination)) {
    const text = readFileSync(destination, "utf8");
    if (!text.includes("name: factory-")) {
      console.log("skip existing " + destination);
      continue;
    }
  }
  cpSync(join(root, "agents", name), destination);
  paths.push(destination);
}

writeFileSync(manifestPath, JSON.stringify({ paths, factoryRoot: root }, null, 2) + "\n");
console.log("installed " + paths.length + " factory paths");
EOF

echo "factory installed. Claude settings files were not modified."
echo "Next: factory doctor"

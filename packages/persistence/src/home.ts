import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type FactoryConfig = { implementModel: string; reviewModel: string; port: number };

const DEFAULTS: FactoryConfig = { implementModel: "sonnet", reviewModel: "opus", port: 4317 };

export function factoryHome(): string {
  return process.env.FACTORY_HOME ?? join(homedir(), ".factory");
}

export function loadConfig(home = factoryHome()): FactoryConfig {
  const file = join(home, "config.json");
  if (!existsSync(file)) return { ...DEFAULTS };
  const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<FactoryConfig>;
  return {
    implementModel: parsed.implementModel || DEFAULTS.implementModel,
    reviewModel: parsed.reviewModel || DEFAULTS.reviewModel,
    port: parsed.port || DEFAULTS.port,
  };
}

export function loadToken(home = factoryHome()): string {
  const file = join(home, "token");
  mkdirSync(home, { recursive: true });
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const token = randomBytes(32).toString("hex");
  writeFileSync(file, `${token}\n`, { mode: 0o600 });
  return token;
}

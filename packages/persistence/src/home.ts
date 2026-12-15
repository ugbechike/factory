import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type FactoryConfig = {
  implementModel?: string;
  reviewModel?: string;
  models?: Partial<
    Record<"discovery" | "planning" | "plan_review" | "implementation" | "code_review", string>
  >;
  port: number;
};

export function factoryHome(): string {
  return process.env.FACTORY_HOME ?? join(homedir(), ".factory");
}

export function loadConfig(home = factoryHome()): FactoryConfig {
  const file = join(home, "config.json");
  if (!existsSync(file)) return { port: 4317 };
  const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<FactoryConfig>;
  return {
    port: parsed.port || 4317,
    ...(parsed.implementModel ? { implementModel: parsed.implementModel } : {}),
    ...(parsed.reviewModel ? { reviewModel: parsed.reviewModel } : {}),
    ...(parsed.models ? { models: parsed.models } : {}),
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

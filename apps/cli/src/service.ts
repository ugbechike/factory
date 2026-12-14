import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { factoryHome, loadConfig, loadToken } from "@factory/persistence";

export function serverPaths() {
  const here = dirname(fileURLToPath(import.meta.url));
  return { server: join(here, "server.js"), dashboard: join(here, "dashboard") };
}

export function startService() {
  const home = factoryHome();
  mkdirSync(home, { recursive: true });
  const running = readServer();
  if (running?.alive) return running;
  const { server, dashboard } = serverPaths();
  const config = loadConfig(home);
  const log = openSync(join(home, "server.log"), "a");
  const child = spawn(process.execPath, [server], {
    detached: true,
    stdio: ["ignore", log, log],
    env: { ...process.env, FACTORY_HOME: home, FACTORY_DASHBOARD: dashboard },
  });
  child.unref();
  const record = { pid: child.pid ?? 0, port: config.port };
  writeFileSync(join(home, "server.json"), JSON.stringify(record));
  return { ...record, alive: true };
}

export function stopService() {
  const running = readServer();
  if (!running) return false;
  if (running.alive && running.command.includes("server.js")) process.kill(running.pid, "SIGTERM");
  rmSync(join(factoryHome(), "server.json"), { force: true });
  return true;
}

export function readServer(): { pid: number; port: number; alive: boolean; command: string } | undefined {
  const file = join(factoryHome(), "server.json");
  if (!existsSync(file)) return undefined;
  const record = JSON.parse(readFileSync(file, "utf8")) as { pid: number; port: number };
  let command = "";
  let alive = false;
  try {
    process.kill(record.pid, 0);
    command = execFileSync("ps", ["-p", String(record.pid), "-o", "command="], { encoding: "utf8" });
    alive = command.includes("server.js");
  } catch {
    alive = false;
  }
  return { ...record, alive, command };
}

export function dashboardUrl() {
  const home = factoryHome();
  const running = startService();
  const token = loadToken(home);
  return `http://127.0.0.1:${running.port}/#${token}`;
}

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { factoryHome, loadConfig, loadToken } from "@factory/persistence";
import { startServer } from "./server.ts";
import { workerLoop } from "./worker.ts";

const home = factoryHome();
const config = loadConfig(home);
const token = loadToken(home);
let stopped = false;
const stop = () => {
  stopped = true;
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
const server = await startServer({
  port: config.port,
  token,
  home,
  ...(process.env.FACTORY_DASHBOARD ? { dashboardDir: process.env.FACTORY_DASHBOARD } : {}),
});
writeFileSync(join(home, "server.json"), JSON.stringify({ pid: process.pid, port: server.port }));
await workerLoop(home, () => stopped);
await server.close();

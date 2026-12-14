import { existsSync, readFileSync, statSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { join, normalize, sep } from "node:path";

export function serveStatic(response: ServerResponse, dashboardDir: string | undefined, pathname: string) {
  const root = dashboardDir || process.env.FACTORY_DASHBOARD;
  if (!root) {
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<p>Factory is running. Build the dashboard to see the board.</p>");
    return;
  }
  const requested = pathname === "/" ? "/index.html" : pathname;
  const file = normalize(join(root, requested));
  const base = normalize(root).endsWith(sep) ? normalize(root) : normalize(root) + sep;
  if (!file.startsWith(base) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404);
    response.end("not found");
    return;
  }
  const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html";
  response.writeHead(200, { "content-type": type, "cache-control": "no-store" });
  response.end(readFileSync(file));
}

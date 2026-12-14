import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { ProjectState } from "@factory/contracts";
import { readJson, withFileLock, writeJsonAtomic } from "@factory/persistence";
import { applyDecision } from "@factory/workflow";
import { authorize, bodyOf, eventFor, send } from "./http.ts";
import { handleProject } from "./projects.ts";
import { serveStatic } from "./static.ts";

type Options = { token: string; stateFile?: string; home?: string; dashboardDir?: string };

export async function startServer(options: Options & { port: number; host?: string }) {
  if (options.host && options.host !== "127.0.0.1") throw new Error("refusing non-local bind");
  const server = createServer((request, response) => {
    void handle(request, response, options, portOf(server) || options.port).catch((error: unknown) => {
      send(response, 500, { error: error instanceof Error ? error.message : "error" });
    });
  });
  await new Promise<void>((resolve) => server.listen(options.port, "127.0.0.1", resolve));
  return {
    port: portOf(server),
    address: "127.0.0.1" as const,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

async function handle(request: IncomingMessage, response: ServerResponse, options: Options, port: number) {
  const url = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
  const host = request.headers.host ?? "";
  if (!host.startsWith("127.0.0.1") && !host.startsWith("localhost")) return send(response, 403, { error: "host" });
  if ((request.method ?? "GET") === "GET" && !url.pathname.startsWith("/api/")) {
    return serveStatic(response, options.dashboardDir, url.pathname);
  }
  const auth = authorize(request, options.token, port);
  if (!auth.ok) return send(response, auth.status, { error: auth.error });
  if (url.pathname === "/api/health") return send(response, 200, { ok: true });
  if (options.stateFile && url.pathname.startsWith("/api/tickets/")) {
    const [, , , ticketId, action] = url.pathname.split("/");
    return mutateFile(response, options.stateFile, ticketId ?? "", action ?? "approve", await bodyOf(request));
  }
  if (options.home) return handleProject(request, response, options.home, url);
  return send(response, 404, { error: "not found" });
}

async function mutateFile(response: ServerResponse, stateFile: string, ticketId: string, action: string, body: Record<string, unknown>) {
  try {
    const next = await withFileLock(stateFile, () => {
      const updated = applyDecision(readJson(stateFile) as ProjectState, ticketId, eventFor(action, body), new Date().toISOString());
      writeJsonAtomic(stateFile, updated);
      return updated;
    });
    return send(response, 200, next);
  } catch (error) {
    return send(response, 409, { error: error instanceof Error ? error.message : "conflict" });
  }
}

function portOf(server: { address: () => unknown }): number {
  const address = server.address();
  return typeof address === "object" && address && "port" in address ? Number(address.port) : 0;
}


import type { IncomingMessage, ServerResponse } from "node:http";
import type { TicketEvent } from "@factory/contracts";

export function eventFor(action: string, body: Record<string, unknown>): TicketEvent {
  if (action === "revise") return { type: "request_revision", note: String(body.note ?? "") };
  if (action === "pause") return { type: "pause" };
  if (action === "resume") return { type: "resume" };
  if (action === "verify") return { type: "human_verify" };
  return { type: "approve", revision: Number(body.revision) };
}

export function send(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify(body));
}

export function bodyOf(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
    });
    request.on("error", reject);
  });
}

export function authorize(request: IncomingMessage, token: string, port: number): { ok: true } | { ok: false; status: number; error: string } {
  const origin = request.headers.origin;
  const allowed = origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
  if (!allowed) return { ok: false, status: 403, error: "origin" };
  if (request.headers.authorization !== `Bearer ${token}`) return { ok: false, status: 401, error: "unauthorized" };
  return { ok: true };
}

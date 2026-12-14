import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { writeJsonAtomic } from "../../../packages/persistence/src/atomic.ts";
import { createTicket } from "../../../packages/workflow/src/ticket.ts";
import { emptyProject } from "../../../packages/workflow/src/ticket.ts";
import { transition } from "../../../packages/workflow/src/transition.ts";
import { startServer } from "./server.ts";

const now = "2026-12-14T20:00:00.000Z";

function awaitingApproval() {
  let ticket = createTicket({ id: "LIN-1", title: "Fix login", priority: 1, now });
  for (const event of [
    { type: "dispatch" } as const,
    {
      type: "plan_ready" as const,
      sessionId: "planner",
      model: "sonnet",
      full: "Implement the check.",
      overview: "Business objective: stop failed logins.",
    },
    { type: "plan_reviewed" as const, sessionId: "reviewer", model: "opus", findings: [] },
  ]) {
    ticket = transition(ticket, event, now);
  }
  return ticket;
}

test("an approval from the dashboard updates the same state the worker reads", async () => {
  const dir = mkdtempSync(join(tmpdir(), "factory-http-"));
  const stateFile = join(dir, "state.json");
  const seeded = {
    ...emptyProject({ projectId: "p1", root: "/tmp/repo", baseBranch: "main", now }),
    tickets: [awaitingApproval()],
  };
  writeJsonAtomic(stateFile, seeded);
  const server = await startServer({ port: 0, token: "secret", stateFile });
  expect(server.address).toBe("127.0.0.1");
  const origin = `http://127.0.0.1:${server.port}`;
  const denied = await fetch(`${origin}/api/tickets/LIN-1/approve`, {
    method: "POST",
    headers: { authorization: "Bearer secret", origin: "http://evil.example", "content-type": "application/json" },
    body: JSON.stringify({ revision: 1 }),
  });
  expect(denied.status).toBe(403);
  const unauth = await fetch(`${origin}/api/tickets/LIN-1/approve`, {
    method: "POST",
    headers: { authorization: "Bearer no", origin, "content-type": "application/json" },
    body: JSON.stringify({ revision: 1 }),
  });
  expect(unauth.status).toBe(401);
  const approved = await fetch(`${origin}/api/tickets/LIN-1/approve`, {
    method: "POST",
    headers: { authorization: "Bearer secret", origin, "content-type": "application/json" },
    body: JSON.stringify({ revision: 1 }),
  });
  expect(approved.status).toBe(200);
  const body = (await approved.json()) as { tickets: { stage: string; approval?: { revision: number } }[] };
  expect(body.tickets[0]?.stage).toBe("implementation");
  expect(body.tickets[0]?.approval?.revision).toBe(1);
  await server.close();
});

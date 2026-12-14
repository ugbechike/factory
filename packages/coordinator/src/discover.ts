import type { GraphNode } from "./graph.ts";

export type DiscoveryResult = { available: boolean; reason: string; tickets: GraphNode[] };

export function readDiscovery(value: unknown): DiscoveryResult {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  if (record.available === false) return { available: false, reason: String(record.reason ?? "Ticket source is unavailable."), tickets: [] };
  const tickets = Array.isArray(record.tickets) ? record.tickets.flatMap(asNode) : [];
  return { available: tickets.length > 0, reason: String(record.reason ?? ""), tickets };
}

function asNode(value: unknown): GraphNode[] {
  if (!value || typeof value !== "object") return [];
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.title !== "string") return [];
  return [{
    id: row.id,
    title: row.title,
    priority: typeof row.priority === "number" ? row.priority : 3,
    blockedBy: strings(row.blockedBy),
    touches: strings(row.touches),
  }];
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export const discoverySchema = {
  type: "object",
  properties: {
    available: { type: "boolean" },
    reason: { type: "string" },
    tickets: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          url: { type: "string" },
          priority: { type: "number" },
          blockedBy: { type: "array", items: { type: "string" } },
          touches: { type: "array", items: { type: "string" } },
          description: { type: "string" },
        },
        required: ["id", "title"],
      },
    },
  },
  required: ["available", "tickets"],
} as const;

export function discoveryPrompt(count: number): string {
  return [
    `List up to ${count} tickets assigned to me.`,
    "Use the connected Linear tools in read-only mode.",
    "Do not post, comment, update, create, or edit anything in Linear or GitHub.",
    "If Linear is not connected, set available to false, say so, and return no tickets.",
    "Include id, title, url, priority, blockedBy, touches, and description.",
  ].join(" ");
}

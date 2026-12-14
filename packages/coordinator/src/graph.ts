import type { BatchItem } from "@factory/contracts";

export type GraphNode = {
  id: string;
  title: string;
  priority: number;
  blockedBy: string[];
  touches: string[];
};

export type RepoContext = {
  baseBranch: string;
  existingBranches: string[];
  externalTouches: { branch: string; files: string[] }[];
};

export type BatchRecommendation = { items: BatchItem[]; order: string[] };

export function recommend(nodes: GraphNode[], ctx: RepoContext): BatchRecommendation {
  const known = new Set(nodes.map((node) => node.id));
  const sorted = [...nodes].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const items = new Map<string, BatchItem>();
  for (const node of sorted) items.set(node.id, classify(node, ctx, known, items));
  return { items: [...items.values()], order: executionOrder([...items.values()]) };
}

function classify(node: GraphNode, ctx: RepoContext, known: Set<string>, items: Map<string, BatchItem>): BatchItem {
  const child = `factory/${node.id}`;
  const external = ctx.externalTouches.find((entry) => shares(node.touches, entry.files));
  if (external) return item(node, ctx, child, "blocked", `overlaps open branch ${external.branch}`, false, ctx.baseBranch);
  const missing = node.blockedBy.find((id) => !known.has(id));
  if (missing) return item(node, ctx, child, "blocked", `blocked until ${missing} merges`, false, ctx.baseBranch);
  const parentId = node.blockedBy.find((id) => items.get(id)?.dispatch);
  const stalled = node.blockedBy.find((id) => items.has(id) && !items.get(id)?.dispatch);
  if (stalled) return item(node, ctx, child, "blocked", `blocked until ${stalled} merges`, false, ctx.baseBranch);
  if (parentId) return stacked(node, ctx, child, items.get(parentId)?.childBranch ?? ctx.baseBranch, `stacks on ${parentId}`);
  const overlap = [...items.values()]
    .filter((entry) => entry.dispatch && shares(node.touches, entry.touches))
    .sort((a, b) => a.priority - b.priority)[0];
  if (!overlap) {
    const reuse = ctx.existingBranches.includes(child) ? " Reuse the existing branch." : "";
    return item(node, ctx, child, "independent", `no blockers or overlapping changes.${reuse}`, true, ctx.baseBranch);
  }
  if (overlap.priority === node.priority) {
    return item(node, ctx, child, "blocked", "overlap requires a human order", false, overlap.childBranch);
  }
  return stacked(node, ctx, child, overlap.childBranch, `overlaps higher-priority ticket ${overlap.id}`);
}

function stacked(node: GraphNode, ctx: RepoContext, child: string, parent: string, reason: string): BatchItem {
  return item(node, ctx, child, "stackable", reason, true, parent);
}

function item(
  node: GraphNode,
  ctx: RepoContext,
  child: string,
  kind: BatchItem["kind"],
  reason: string,
  dispatch: boolean,
  parent: string,
): BatchItem {
  return {
    id: node.id,
    title: node.title,
    kind,
    reason,
    parentBranch: parent,
    childBranch: child,
    prBase: kind === "independent" ? ctx.baseBranch : parent,
    dispatch,
    priority: node.priority,
    blockedBy: node.blockedBy,
    touches: node.touches,
  };
}

function executionOrder(items: BatchItem[]): string[] {
  const dispatchable = items.filter((entry) => entry.dispatch);
  const placed = new Set<string>();
  const order: string[] = [];
  while (order.length < dispatchable.length) {
    const ready = dispatchable
      .filter((entry) => !placed.has(entry.id) && parentsReady(entry, items, placed))
      .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
    const next = ready[0];
    if (!next) break;
    placed.add(next.id);
    order.push(next.id);
  }
  return order;
}

function parentsReady(entry: BatchItem, items: BatchItem[], placed: Set<string>): boolean {
  if (entry.kind !== "stackable") return true;
  const parent = items.find((candidate) => candidate.childBranch === entry.parentBranch);
  return !parent || placed.has(parent.id);
}

function shares(left: string[], right: string[]): boolean {
  const files = new Set(left);
  return right.some((file) => files.has(file));
}

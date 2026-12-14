---
name: factory-dependencies
description: Classify tickets as independent, blocked, or suitable for a stacked pull request.
---

# Dependencies

Build the graph before creating a branch.

- Independent: no blocker and no overlapping files. Branch from the repository base. The pull request targets that base.
- Blocked: it waits on a change that is not in this batch, or it overlaps another ticket of equal priority. Do not start it.
- Stackable: it depends on another ticket in the batch, or it overlaps a higher-priority ticket. Name the parent branch, the child branch, and the pull request base. Wait for approval before creating the child.

Never invent a second branch name when that branch already exists. Never force-push or rebase in order to stack.

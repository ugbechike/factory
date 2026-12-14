# Engineering guide

This file is the only copy of the engineering rules for the factory repository. `CLAUDE.md` and `.cursor/rules` point here. Do not duplicate these instructions.

## What this repository is

A local-first engineering factory. It coordinates Claude Code sessions around tickets. It is not a custom coding agent, an IDE, or a hosted service.

## Layout

- `packages/contracts` — shared types.
- `packages/workflow` — ticket lifecycle, approvals, reconciliation. Pure domain logic.
- `packages/coordinator` — dependency graph, batch recommendation, one execution step.
- `packages/persistence` — atomic JSON state outside this git repository.
- `packages/worktrees` — git worktree operations.
- `packages/claude-adapter` — Claude Code CLI arguments, output parsing, doctor checks.
- `apps/cli` — `factory` commands.
- `apps/server` — localhost API, worker loop, static dashboard.
- `apps/dashboard` — React UI. It reads and writes the same state as the CLI.
- `skills` and `agents` — source for the user-level Claude Code install.

Domain code must not import Node filesystem, git, HTTP, or the Claude CLI. Infrastructure and integrations sit behind the coordinator and the server.

## Working rules

- TypeScript strict mode. No `any`.
- No handwritten source file longer than 250 lines. Generated output and lockfiles are exempt.
- Test-driven development for behavior: write the failing test, implement, make it pass, then refactor.
- Formatting, lint, typecheck, and tests are `pnpm check`.
- Prefer a vertical slice over a new abstraction.
- Routine engineering choices and valid routine review findings proceed. Escalate material business decisions, security concerns, ambiguous requirements, significant scope changes, and real blockers.
- Automatic repair loops stop at two. Surface what remains.
- The implementation session must not review its own work. Plan review and code review use a fresh session id and the configured review model. Never silently substitute another model.
- Do not present a plan for approval until independent plan review has finished. An approval names a plan revision. A newer revision invalidates it.
- Never force-push, rebase published work, reset a dirty tree, duplicate a branch, ticket, or pull request, or delete uncommitted work.
- Never pass `--dangerously-skip-permissions` or `--permission-mode bypassPermissions`.
- Never merge a pull request or publish a comment on the user's behalf.
- Bind the server to `127.0.0.1` only. Require a bearer token and a matching localhost `Origin` on mutating requests.
- Project state lives under `~/.factory/projects`, keyed by git remote or absolute path. Do not commit client execution state.

## Ticket stages

`selected → planning → plan_review → awaiting_approval → implementation → verification → code_review → resolve_findings → awaiting_verification → draft_pr → pr_monitoring → merged`

`paused` and `attention` are flags, not stages. Human gates are batch approval, plan approval, and verification. Merge is observed, not performed.

## Commands

`pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm check`, `pnpm factory -- doctor`.

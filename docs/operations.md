# Operations

## Layout

Domain decisions live in `packages/workflow` and `packages/coordinator`. Git and Claude Code are adapters. The CLI, server, and dashboard are presentation. They call the same state transitions.

## State

`~/.factory/config.json` may set `implementModel`, `reviewModel`, and `port`. Defaults are `sonnet`, `opus`, and `4317`.

`~/.factory/token` is the localhost bearer token, created on first start.

Each repository gets `~/.factory/projects/<id>/state.json`. The id is a hash of the git remote, or of the absolute path when there is no remote. Worktrees are created outside the client working tree. Factory does not commit that state into the client or into this repository.

## Lifecycle

`selected → planning → plan_review → awaiting_approval → implementation → verification → code_review → resolve_findings → awaiting_verification → draft_pr → pr_monitoring → merged`

The worker launches a fresh Claude session for plan review and code review on `reviewModel`. It does not retry those reviews on `implementModel`. Two repair rounds is the limit. After that the finding stays on the ticket.

Human gates are the batch, the plan revision, and verification. Merge is observed from the open pull request. Factory does not merge.

Restart reconciles git branches, dirty worktrees, and pull requests. A session that died is not marked successful.

## Security

The server listens on `127.0.0.1` only. Mutating requests need the bearer token and a localhost `Origin`. Claude is never started with permission bypass. Implementation sessions are not given a blanket shell. The worker runs the repository test command itself.

## Commands

`factory doctor` checks the Claude version, Claude login from `claude auth status`, a live probe of the configured review model, GitHub CLI auth, Linear MCP, and whether the factory skill is installed. Linear and GitHub do not block readiness. A failed review-model probe does.

`factory pick` is read-only. `factory approve-batch` records approval and lets the worker create branches. `factory approve <id> --revision <n>` releases implementation.

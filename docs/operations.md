# Operations

## Layout

Domain decisions live in `packages/workflow` and `packages/coordinator`. Git and Claude Code are adapters. The CLI, server, and dashboard are presentation. They call the same state transitions.

## State

`~/.factory/config.json` may set `port` (default 4317) and explicit stage models. Omitted stages inherit Claude Code's own model. Existing `implementModel` and `reviewModel` values still apply to their stages. A batch can override one stage with `factory pick --model plan_review=sonnet`. The proposal lists the resolved selection before approval.

`~/.factory/token` is the localhost bearer token, created on first start.

Each repository gets `~/.factory/projects/<id>/state.json`. The id is a hash of the git remote, or of the absolute path when there is no remote. Worktrees are created outside the client working tree. Factory does not commit that state into the client or into this repository.

## Lifecycle

`selected → planning → plan_review → awaiting_approval → implementation → verification → code_review → resolve_findings → awaiting_verification → draft_pr → pr_monitoring → merged`

The worker launches a fresh Claude session for plan review and code review. It does not substitute another model when the selected one is rejected. That ticket pauses at the failed stage; other tickets continue. `factory retry-model <id> --stage <stage> --model <model>` retries the same stage and keeps the work already done. A new plan revision clears the previous approval. Two repair rounds is the limit. After that the finding stays on the ticket.

Human gates are the batch, the plan revision, and verification. Merge is observed from the open pull request. Factory does not merge.

Restart reconciles git branches, dirty worktrees, and pull requests. A session that died is not marked successful.

## Security

The server listens on `127.0.0.1` only. Mutating requests need the bearer token and a localhost `Origin`. Claude is never started with permission bypass. Implementation sessions are not given a blanket shell. The worker runs the repository test command itself.

## Commands

`factory doctor` checks the Claude installation, login, GitHub CLI, Linear MCP, and the factory skill. It does not run a model or set a spending cap. Model access is reported as not verified. `factory doctor --check-models` runs one live probe with Claude's own model and account limits. Linear and GitHub do not block readiness.

`factory pick` is read-only. `factory approve-batch` records approval and lets the worker create branches. `factory approve <id> --revision <n>` releases implementation.

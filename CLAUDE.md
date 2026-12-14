# Claude Code

The canonical engineering guide for this repository is [AGENTS.md](./AGENTS.md). Read it before making changes. Do not duplicate it.

Claude-specific notes:

- Client-repo skills and agents install under the user Claude directory. They do not replace this file.
- Programmatic sessions use `claude -p` with `--output-format json`. Never pass `--dangerously-skip-permissions` or `--permission-mode bypassPermissions`.
- A review session uses a new session id and the configured review model. Do not resume the implementation session to review it.

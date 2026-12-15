# Factory

A local engineering factory for Claude Code. It picks assigned tickets, plans them, waits for you, and runs each approved ticket in its own git worktree.

The canonical engineering rules are in [AGENTS.md](./AGENTS.md). Operator notes are in [docs/operations.md](./docs/operations.md).

## Install

```bash
./install.sh
factory doctor
```

Installation copies skills and agents into your Claude config and links `factory` onto `PATH`. It does not edit Claude settings, hooks, or client repositories. Run `./uninstall.sh` to remove only the paths the install recorded. `./uninstall.sh --purge` also deletes `~/.factory`.

## Use

```bash
factory start
factory status
factory dashboard
factory stop
```

In any authorized repository:

```bash
claude
```

Then:

```text
/factory
```

Or from the shell: `factory pick`, `factory approve-batch`.

State for each repository lives under `~/.factory/projects`, outside this git repository. The dashboard and the CLI write the same files. Approving a plan changes that state, which is what the worker reads.

## Limits in this version

- Claude Code must already be logged in. An expired OAuth token stops execution. Factory does not switch models or impose a spending cap. Stages inherit Claude's model unless a project or batch setting names one.
- Linear discovery uses the Linear MCP server already configured for Claude Code. If it is not connected, `factory pick` reports that and does not invent tickets.
- Draft pull requests use `gh`. Factory never merges and never posts comments.
- There is no database. The server binds to `127.0.0.1` and requires a bearer token.

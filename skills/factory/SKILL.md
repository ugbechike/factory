---
name: factory
description: Start the local engineering factory for the current repository. Use when the user types /factory or asks the factory to pick, plan, or run tickets.
---

# Factory

The factory coordinates ticket work. It is not a second coding agent inside this chat.

1. Run `factory doctor`. Report every failing check. Do not invent a substitute model, tracker, or credential.
2. Run `factory pick` in this repository. It reads assigned tickets through the already connected Linear tools and does not post, edit, or comment.
3. Show the printed proposal: execution order, parent branch, child branch, and pull request base. Do not create branches yourself.
4. Wait for the user to approve the batch with `factory approve-batch` or the localhost dashboard.
5. Leave implementation, review, and draft pull requests to the factory worker. Each ticket runs in its own git worktree.
6. Do not add factory files to this repository. State stays in `~/.factory`.
7. Do not force-push, rebase published work, merge, or comment on a pull request.

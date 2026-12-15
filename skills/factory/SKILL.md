---
name: factory
description: Start the local engineering factory for the current repository. Use when the user types /factory or asks the factory to pick, plan, or run tickets.
---

# Factory

The factory coordinates ticket work. It is not a second coding agent inside this chat.

1. Run `factory doctor`. Report every failing check. Do not invent a substitute model, tracker, or credential.
2. Run `factory pick` in this repository. It reads assigned tickets through the already connected Linear tools and does not post, edit, or comment. If the user named a model for a stage, pass `--model <stage>=<model>` only for that stage. Stages are `discovery`, `planning`, `plan_review`, `implementation`, and `code_review`. Omit the flag to inherit Claude Code's model.
3. Show the printed proposal: model selection, execution order, parent branch, child branch, and pull request base. Do not create branches yourself.
4. Wait for the user to approve the batch with `factory approve-batch` or the localhost dashboard.
5. Leave implementation, review, and draft pull requests to the factory worker. Each ticket runs in its own git worktree.
6. Do not add factory files to this repository. State stays in `~/.factory`.
7. Do not force-push, rebase published work, merge, or comment on a pull request.
8. If a ticket pauses because its model was rejected, do not choose a substitute. Tell the operator the stage and the command `factory retry-model <id> --stage <stage> --model <model>`.

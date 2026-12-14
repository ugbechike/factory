---
name: factory-standards-review
description: Review a change on two axes, spec and standards, in a fresh session that did not implement it.
---

# Standards and spec review

Use a new session and the configured review model. Do not resume the implementation session.

- Spec: does the diff do what the approved plan says, and nothing material beyond it?
- Standards: does it follow the repository instructions, tests, and layering?

Report findings with severity. Routine findings can be fixed. Material findings, security issues, and unclear requirements go to the user. Stop after two unsuccessful repair rounds and leave the remaining findings visible.

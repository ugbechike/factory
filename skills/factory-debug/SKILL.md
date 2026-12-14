---
name: factory-debug
description: Debug with a tight failing signal before changing production code. Use when something fails, throws, or regresses.
---

# Debugging

Get a signal that fails on this bug and passes when the bug is gone. Prefer a failing test, then a script, then a narrower harness.

Write down the hypothesis the signal can reject. Change one thing at a time. After the cause is known, add the regression test, then fix the code. Redact secrets from anything you quote.

If you cannot build a signal, say so and stop. Do not patch from a guess.

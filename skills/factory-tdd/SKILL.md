---
name: factory-tdd
description: Build one behavior at a time with a failing test, then the smallest implementation that passes.
---

# Test-driven development

Use this for a behavior with an observable result. Agree the public boundary first. Do not test private helpers.

1. Write one failing test at that boundary.
2. Write only enough code to pass it.
3. Repeat for the next behavior.

Skip the loop for wiring that has no independent outcome. Do not mock the unit under test. The factory runs the repository test command after implementation.

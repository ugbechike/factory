---
name: factory-codebase-design
description: Keep modules deep, with a small interface and tests at that interface.
---

# Codebase design

Put behavior behind a small interface. Callers should not need the internals. Test through the interface that already exists when one is there.

Keep domain rules out of the HTTP server, the git adapter, and the dashboard. A file that mixes a policy with process spawning is in the wrong layer.

Prefer a change inside an existing module over a new package.

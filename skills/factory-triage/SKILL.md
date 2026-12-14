---
name: factory-triage
description: Discover and prioritize assigned tickets before any implementation. Use when choosing what to work on next.
---

# Ticket discovery

Read the tracker in read-only mode. For each candidate record the id, title, priority, blockers, and the modules it is likely to touch.

Prefer work that is assigned, unblocked, and does not overlap an open branch. Say which tickets can run together and which must wait. Do not create or edit tracker items while discovering them.

Stop after a ranked batch. The factory command `factory pick` stores that batch for approval.

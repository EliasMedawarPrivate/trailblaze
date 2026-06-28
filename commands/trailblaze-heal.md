---
description: Attempt an AI repair of a failed deterministic test, validate it, and version it
argument-hint: "<test-id> [--profile admin]"
---

Auto-heal the failed test `$ARGUMENTS`.

Healing repairs **UI-only** issues (selector changes, renamed/moved elements,
timing). It never modifies business assertions (`expected:`). A repair is only kept
if it passes validation by replaying.

1. Run: `node <plugin>/src/cli.js heal $ARGUMENTS`.
2. Report the outcome:
   - If healed: the new version `healed/<id>.v<N>.healed.yaml`, the per-step diff,
     confidence, and that replay now passes.
   - If not healed: the reason (not repairable / validation failed) and the
     recommendation for human review. The previous version is kept untouched.
3. Link the updated run report and board.

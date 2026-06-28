---
description: Repair a failed deterministic test (you decide the UI-only fix; plugin validates + versions)
argument-hint: "<test-id> [--profile admin]"
allowed-tools: Bash, Read, Edit
---

Heal the failed test `$ARGUMENTS`. **You decide the repair — no external AI API.**
Follow `skills/trailblaze/references/claude-healing.md`.

CLI base: `node "${CLAUDE_PLUGIN_ROOT}/src/cli.js"`

1. `trailblaze context <id>` → read `ai-tests/artifacts/failures/<id>.json` plus the
   DOM snapshot and screenshot.
2. Decide if this is **UI-only** (selector/rename/move/timing) — repairable — or a
   real bug / business-logic change — NOT repairable (recommend human review, stop).
3. If repairable, find the replacement selector in the DOM and apply it:
   `trailblaze heal <id> --step <stepId> --action '<json>' [--add-wait '<json>'] --cause <c> --confidence <n> --note "…"`
   The plugin replaces only that step's action, copies `expected:` verbatim (assertions
   are immutable), validates by replaying, and versions it as `healed/<id>.v<N>.healed.yaml`
   only if validation passes.
4. Report the new version, the per-step diff, and that replay now passes — or, if not
   healed, the reason and that the old version is unchanged.

Never modify business assertions to make a test pass.

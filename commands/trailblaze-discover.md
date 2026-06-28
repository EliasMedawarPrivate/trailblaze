---
description: Discover a test — AI drives the browser once and records a deterministic Playwright test
argument-hint: "<spec-id> [--profile admin] [--headed]"
---

Run Trailblaze discovery for `$ARGUMENTS`.

Discovery uses AI **once** to explore the UI and record a deterministic, replayable
test. It requires `ANTHROPIC_API_KEY`, Playwright installed, and Node 18+.

1. Ensure a spec exists at `ai-tests/specs/<id>.yaml`. If the user described the test
   in natural language, first convert it into a spec following `skills/trailblaze/references/spec-format.md`.
2. Run: `node <plugin>/src/cli.js discover $ARGUMENTS`.
3. Report what was recorded: the new `generated/instructions/<id>.yaml`, the generated
   `generated/playwright/<id>.spec.ts`, and the run report path.
4. Remind the user that future runs should use **replay** (no AI).

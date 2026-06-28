---
description: Replay a deterministic test with Playwright (no AI)
argument-hint: "<test-id> [--profile admin] [--dry-run] [--headed]"
---

Replay the deterministic test `$ARGUMENTS`. This never contacts an LLM.

1. Run: `node <plugin>/src/cli.js replay $ARGUMENTS`.
   - Add `--dry-run` to simulate without a browser (useful for validating wiring/CI).
2. Summarize the result: status, duration, failed step (if any), and link the run
   report (`ai-tests/reports/latest.html`) and board (`ai-tests/board/index.html`).
3. If it failed, suggest `trailblaze analyze <id>` (explain) or `trailblaze heal <id>`
   (attempt an AI repair).

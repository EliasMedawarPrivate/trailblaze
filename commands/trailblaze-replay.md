---
description: Replay a deterministic test with Playwright (no AI)
argument-hint: "<test-id> [--profile admin] [--dry-run] [--headed]"
allowed-tools: Bash, Read
---

Replay the deterministic test `$ARGUMENTS`. This never uses AI.

1. Run: `node "${CLAUDE_PLUGIN_ROOT}/src/cli.js" replay $ARGUMENTS`
   (add `--dry-run` to simulate without a browser).
2. Summarize status, duration, and the failed step (if any); link the run report
   (`ai-tests/reports/latest.html`) and board (`ai-tests/board/index.html`).
3. If it failed, offer `/trailblaze-analyze <id>` (explain) or `/trailblaze-heal <id>`
   (you repair it).

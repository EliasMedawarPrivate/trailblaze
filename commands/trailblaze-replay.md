---
description: Replay a deterministic test on local Lightpanda Docker (no AI or Chrome)
argument-hint: "<test-id> [--profile admin] [--dry-run]"
allowed-tools: Bash, Read
---

Replay the deterministic test `$ARGUMENTS`. This never uses AI.

1. Run: `node "${CLAUDE_PLUGIN_ROOT}/src/cli.js" replay $ARGUMENTS`
   (add `--dry-run` to simulate without a Lightpanda connection).
2. Summarize status, duration, and the failed step (if any); link the run report
   (`ai-tests/reports/latest.html`) and board (`ai-tests/board/index.html`).
3. If it failed, offer `/trailblaze-analyze <id>` (explain) or `/trailblaze-heal <id>`
   (you repair it).

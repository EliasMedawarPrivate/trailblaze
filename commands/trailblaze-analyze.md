---
description: Explain why a deterministic test failed (you read the failure bundle; read-only)
argument-hint: "<test-id> [--profile admin]"
allowed-tools: Bash, Read
---

Explain the failure of `$ARGUMENTS`. **You do the analysis — no external AI API.**
This is read-only; do not change any files.

1. Run: `node "${CLAUDE_PLUGIN_ROOT}/src/cli.js" context $ARGUMENTS`
   It runs replay and writes `ai-tests/artifacts/failures/<id>.json`.
2. Read that bundle plus the referenced `domSnapshot` and `screenshot`.
3. Classify the cause (selector change / renamed / moved / timing / loading / layout /
   ui-redesign / business-logic / application-bug) and explain it with evidence.
4. If it's a UI/selector/timing issue, recommend `/trailblaze-heal <id>`. If it's a
   real bug or a business-logic change, recommend human review and do NOT heal.

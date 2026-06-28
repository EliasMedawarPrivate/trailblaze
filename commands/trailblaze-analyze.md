---
description: Use AI to explain why a deterministic test failed (read-only)
argument-hint: "<test-id> [--profile admin]"
---

Analyze the failure of `$ARGUMENTS` with AI. This is read-only — it never changes
files.

1. Run: `node <plugin>/src/cli.js analyze $ARGUMENTS`.
2. Present the AI's classification (cause), confidence, explanation, and
   recommendation.
3. If the cause is a UI/selector/timing issue, suggest `trailblaze heal <id>`. If it
   looks like a real application bug or a business-logic change, recommend human review
   and do **not** auto-heal.

---
description: Discover a browser test — drive the app once and record a deterministic Playwright test
argument-hint: "<spec-id> [--profile admin]"
allowed-tools: Bash, Read, Write, Edit, Glob, Grep
---

Discover the test `$ARGUMENTS` by driving the browser yourself and recording each
action deterministically. This includes Flutter web apps: enable Flutter's
Semantics/accessibility tree when needed and use accessible browser locators.
**You are the intelligence — do not call any external AI API.** Follow
`skills/trailblaze/references/discovery.md` exactly.

CLI base: `node "${CLAUDE_PLUGIN_ROOT}/src/cli.js"`

1. Ensure a spec exists at `ai-tests/specs/<id>.yaml` (write one from the user's
   natural-language description first, per `references/spec-format.md`). Discover any
   missing `requires:` dependencies first.
2. `trailblaze start <id>` to initialize the instruction file.
3. Open the app and perform each step with your browser tools. For each successful
   action, pick the most stable selector (`selector-priority.md`) and record it:
   `trailblaze record <id> --action '<json>' --step-id <s> [--screenshot after]`.
   Use runtime variables (`{{random.*}}`, `{{static.*}}`, `{{steps.*}}`) and
   translation keys instead of literals/visible text.
4. Add assertions: `trailblaze expect <id> --assert '<json>'`.
5. `trailblaze codegen <id>` then `trailblaze replay <id>` to validate determinism.
6. Report the created instruction file, generated `*.spec.ts`, and the run report.
   Remind the user future runs use `trailblaze replay` (no AI).

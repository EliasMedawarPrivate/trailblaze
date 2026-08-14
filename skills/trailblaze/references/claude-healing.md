# Legacy healing reference

Use [`healing.md`](healing.md), the shared procedure for Codex and Claude Code.

<!--
The original Claude-specific procedure remains below for backwards-compatible
links. New skill workflows must use healing.md.
-->

# Triage & healing procedure for Claude Code

When `trailblaze replay <id>` fails, YOU (Claude Code) decide what happened and
whether it is safely repairable. The plugin only applies, validates, and versions
your decision — it never calls a model and never changes business assertions.

Run the CLI as: `node "${CLAUDE_PLUGIN_ROOT}/src/cli.js" <command> [--root <projectRoot>]`.

## 1. Get the failure context

```
trailblaze context <id>          # runs replay, writes artifacts/failures/<id>.json
```

The bundle contains: `failedStep`, `verb`, `failedSelector`, `attemptedAction`,
`error`, `url`, and paths to `domSnapshot` and `log`. Read the rendered DOM and
accessibility state; Lightpanda does not provide graphical screenshots or traces.

## 2. Classify the cause

Decide which it is:

- **UI-only (repairable):** selector changed, element renamed/moved, timing/loading,
  a wait is needed, minor layout/redesign. → proceed to heal.
- **NOT repairable:** the assertion is genuinely false, a real application bug, or a
  business-logic change. → **do not heal.** Explain it to the user and recommend human
  review. Never "fix" a test by weakening what it verifies.

## 3. Apply a UI-only repair (if repairable)

Find the replacement selector in the DOM snapshot (prefer `testId`/`role` per
`selector-priority.md`). Then:

```
trailblaze heal <id> --step <stepId> \
  --action '{"click":{"testId":"save-customer","role":"button"}}' \
  --cause selector-change --confidence 0.9 --note "save button testId renamed"
```

Add a wait if the issue is timing:

```
trailblaze heal <id> --step <stepId> \
  --action '{"click":{"testId":"save"}}' \
  --add-wait '{"waitFor":{"testId":"save","state":"visible"}}' \
  --cause timing
```

What the plugin guarantees:
- It replaces **only** that step's action (and optionally inserts a wait before it).
- It copies `expected:` **verbatim** — assertions are immutable to healing.
- It **validates by replaying** the candidate. The healed file is saved as
  `healed/<id>.v<N>.healed.yaml` **only if validation passes**; replay then auto-loads
  the latest healed version. If validation fails, the old version is kept untouched.

## 4. Confirm and report

On success, `trailblaze heal` re-runs replay and updates the report + board, which now
show the healed badge, the per-step diff, your `cause`/`confidence`/`note`, and a green
run. Report the new version and the diff to the user.

If healing is not appropriate, say so plainly and point to the failure bundle and
report so a human can review.

## Hard rules

- Never modify anything under `expected:` to make a test pass.
- Never lower stability (e.g. switching a `testId` to brittle `text`/`css`) unless no
  better selector exists; if so, flag it for the developer to add a `data-testid`.
- A repair that doesn't pass validation is not a repair — leave the old version in place.

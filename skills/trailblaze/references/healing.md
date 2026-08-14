# Triage and healing procedure for Codex and Claude Code

When `trailblaze replay <id>` fails, the active agent determines the cause and
whether a UI-only repair is safe. The plugin applies, validates, and versions the
decision; it never changes business assertions.

Run the CLI as `trailblaze <command>` when installed, or as
`node /path/to/trailblaze/src/cli.js <command>`. Add `--root <projectRoot>` when the
target project is elsewhere.

## 1. Get failure context

```sh
trailblaze context <id>
```

Read the failure bundle under `artifacts/failures/`. It includes the failed step,
action, selector, error, URL, and paths to DOM and logs. Lightpanda does not
provide graphical screenshots or Playwright traces.

## 2. Classify the cause

- **Repairable UI change:** selector changed, element was renamed or moved, a wait
  is missing, or a minor layout/loading change occurred.
- **Not repairable:** a business assertion is false, the application has a real bug,
  or business logic changed. Do not heal; report the failure for human review.

For Flutter web, check whether the Semantics/accessibility tree disappeared or a
semantic label/role changed before considering a selector repair.

## 3. Apply only a UI repair

Prefer a stable replacement selector, then validate it:

```sh
trailblaze heal <id> --step <stepId> \
  --action '{"click":{"semanticsLabel":"Save","role":"button"}}' \
  --cause selector-change --confidence 0.9 --note "accessible label changed"
```

For timing:

```sh
trailblaze heal <id> --step <stepId> \
  --action '{"click":{"testId":"save"}}' \
  --add-wait '{"waitFor":{"testId":"save","state":"visible"}}' \
  --cause timing
```

The plugin replaces only the failed action, copies `expected:` verbatim, replays
the candidate, and saves a versioned healed file only after validation passes.
If validation fails, the original instructions remain active.

## Hard rules

- Never modify `expected:` to make a test pass.
- Never put credentials or tokens into a healed file.
- Do not lower selector stability to raw `text`/`css` unless no better option exists;
  recommend a `data-testid` or Flutter `Semantics` label when needed.
- Report the healed version, diff, confidence, and validation result.

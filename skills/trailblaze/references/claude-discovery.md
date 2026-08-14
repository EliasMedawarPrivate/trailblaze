# Legacy discovery reference

Use [`discovery.md`](discovery.md), the shared procedure for Codex and Claude Code.

<!--
The original Claude-specific procedure remains below for backwards-compatible
links. New skill workflows must use discovery.md.
-->

# Discovery procedure for Claude Code

This is the step-by-step you (Claude Code) follow to discover a test. You ARE the
intelligence — there is no LLM API in the plugin. You observe the UI, decide the
action, and persist each decision through the CLI so the result is a deterministic,
human-readable file.

Run the CLI as: `node "${CLAUDE_PLUGIN_ROOT}/src/cli.js" <command> [--root <projectRoot>]`
(the `--root` is the project that contains `/ai-tests`; omit it if you're in that dir).

## 0. Preconditions

- An `/ai-tests` folder exists (`trailblaze init` if not).
- A spec describing intent exists at `specs/<id>.yaml` (or `reusable/<id>.yaml`). If
  the user gave only a natural-language description, first write that spec following
  `spec-format.md`.
- Local Lightpanda Docker is reachable at the configured CDP endpoint, and the app
  is reachable from that container at `baseURL`.
- For a Flutter web app, the browser's Flutter Semantics/accessibility tree is
  available. If it is not, activate the page's `Enable accessibility` control
  before recording actions.
- Any `requires:` dependencies have already been discovered (they need their own
  `generated/instructions/*.yaml` to be replayable inside this test). Discover them
  first if missing.

## 1. Initialize the instruction file

```
trailblaze start <id>            # copies id/name/profile/requires/data from the spec
```

## 2. Drive local Lightpanda and record each step

Connect Playwright to local Lightpanda Docker with `chromium.connectOverCDP`; never
launch or fall back to Chrome, use an in-app browser, or use Lightpanda Cloud. Perform
the spec's steps one at a time. For a Flutter web target, inspect the
accessibility tree after enabling Flutter semantics when necessary. For each
natural-language step:

1. **Observe** the current page (read the accessibility tree / DOM).
2. **Choose a selector** using the priority in `selector-priority.md`: prefer
   `testId` when emitted, then Flutter `semanticsLabel`, then `selector`,
   `translationKey`, then `role`+`name`, … Avoid raw visible `text`/`css` unless
   nothing better exists. Where helpful, include one or two fallbacks in the same
   selector object to make future healing cheaper.
3. **Perform** the action in the browser to confirm it works.
4. **Record** it deterministically:

```
trailblaze record <id> --step-id open   --goto /customers
trailblaze record <id> --step-id new    --action '{"click":{"testId":"new-customer","translationKey":"customers.new","role":"button"}}'
trailblaze record <id> --step-id company --action '{"fill":{"testId":"company-name","value":"{{companyName}}"}}'
trailblaze record <id> --step-id save   --action '{"click":{"testId":"save","translationKey":"common.save"}}' \
  --capture '{"customerId":{"fromAttribute":{"selector":"[data-customer-id]","name":"data-customer-id"}}}'
```

Rules while recording:
- Use **runtime variables** instead of literals where the spec implies generated data:
  `{{random.companyName}}`, `{{random.email}}`, `{{static.adminEmail}}`,
  `{{steps.<id>.<field>}}` for values captured earlier. (Declare random ones in the
  spec's `data:`; `start` copies them.)
- Use **translation keys**, not visible strings, when the UI text is localized.
- Keep one action per `record` call; give each step a meaningful `--step-id`.

## 3. Record the assertions

Translate the spec's `expected:` (natural language) into structured assertions:

```
trailblaze expect <id> --assert '{"visible":{"text":"{{companyName}}"}}'
```

See `actions.md` for the full assertion grammar. These are the business checks — the
healer will never modify them later.

## 4. Generate the Playwright test and validate determinism

```
trailblaze codegen <id>          # writes generated/playwright/<id>.spec.ts
trailblaze replay <id>           # deterministic run, NO AI; writes report + board
```

If replay passes, discovery is complete: the test is now deterministic and will
replay forever without you. If it fails, fix the offending recorded step (re-run
`record` for that `--step-id`, or edit the instruction YAML directly) and replay again.

## 5. Report back

Tell the user what was created: `generated/instructions/<id>.yaml`, the generated
`*.spec.ts`, the run report (`reports/latest.html`), and the board
(`board/index.html`). Remind them that future runs use plain `trailblaze replay`.

## Tips

- You can validate wiring without a live Lightpanda connection using
  `trailblaze replay <id> --dry-run`; this is not live validation.
- If a web step has no stable selector, ask the developer to add a `data-testid` (or,
  for Flutter, a `Semantics(label: ...)` wrapper); record a `role`/`label` fallback
  in the meantime.
- Prefer `waitFor` over `waitForTimeout`.

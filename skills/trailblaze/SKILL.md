---
name: trailblaze
description: >-
  Author, run, replay, triage, and auto-heal browser end-to-end tests against a
  local Lightpanda Docker service under an `/ai-tests` folder. Describe a test in
  natural language; the active agent (Codex or Claude Code) connects to Lightpanda
  over CDP once to discover the flow, recording a deterministic instruction file
  and runnable Playwright test that replay forever with NO LLM and without Chrome.
  Use this when the user wants to create, discover, record, replay, debug, heal, or
  report on Lightpanda-backed browser E2E tests, including Flutter web apps that
  expose a Semantics/accessibility DOM. Native Android/iOS tests are outside this skill.
---

# Trailblaze — Local Lightpanda Testing & Recording

Trailblaze is the **source of truth** for how agent-managed browser tests are
specified, stored, executed, healed, and reported. The companion **plugin** (the
`trailblaze` CLI) provides the deterministic mechanics; **this Skill tells the active
agent how to perform discovery, triage, and healing** using its own tools.

> Core principle: **the agent helps create tests, not run them.** Discovery, failure
> analysis, and auto-healing are performed by **Codex or Claude Code** through the
> local Lightpanda CDP endpoint and file tools — not by any LLM API embedded in the plugin. Every successful discovery
> reduces future agent involvement: once recorded, a test is fully deterministic and
> replays in local dev and CI with **no LLM at all**. Flutter web follows the same
> CDP path; it is not switched to a native-device test runner. **Never launch or
> fall back to Chrome/Chromium.** `chromium.connectOverCDP` is only Playwright's CDP
> client API; it attaches to Lightpanda and does not start a Chromium binary.

## Who provides the intelligence

| Job | Who does it |
|---|---|
| Understand the UI, choose elements, decide the next action (discovery) | **Codex or Claude Code** (Lightpanda CDP + DOM/AX tree + reasoning) |
| Persist a recorded step / assertion to the deterministic file | `trailblaze start \| record \| expect` (plugin) |
| Run the test deterministically | `trailblaze replay` (Playwright CDP client → local Lightpanda, **no AI**) |
| Explain a failure, decide a repair | **Codex or Claude Code** (reads the failure bundle) |
| Apply + validate + version a repair | `trailblaze heal` (plugin, **no AI**) |

The plugin never calls an external model. When this Skill says "discover" or "heal",
**the active agent is the actor**, and it persists every decision through the CLI so the
result is a transparent, deterministic file. See:
- `references/discovery.md` — exact discovery procedure for Codex and Claude Code
- `references/healing.md` — exact triage & healing procedure for Codex and Claude Code

---

## The `/ai-tests` contract

All AI-managed tests live in a single folder at the project root: `/ai-tests/`.
If it doesn't exist, the plugin creates it (`trailblaze init`). A developer must be
able to understand every test, dependency, report, and auto-healed change by
inspecting this directory alone.

```text
/ai-tests/
  README.md                      # generated overview of this folder
  config/
    ai-tests.config.yaml         # baseURL, Lightpanda CDP endpoint, env, locale, dirs
    profiles.yaml                # the 3 browser profiles (admin/userA/userB)
    translations.yaml            # which i18n files to load + locale
  specs/                         # human-authored / NL-derived specs (intent)
    login.yaml
    create_customer.yaml
  reusable/                      # composable building blocks referenced via `requires`
    login.yaml
    onboarding.yaml
  generated/
    instructions/               # deterministic replay instructions (AI output, replay input)
      create_customer.yaml
    playwright/                 # runnable *.spec.ts (CI-ready, no LLM; Flutter web too)
      create_customer.spec.ts
  healed/                        # versioned auto-healed instructions (foo.v2.healed.yaml)
  data/
    test-data.yaml              # static + named test data
    runtime-values.json         # values produced during runs (transient)
  artifacts/
    logs/ dom/ profiles/         # DOM/log evidence + per-profile storage state
  reports/
    index.html                  # history of all runs (data-driven)
    latest.html                 # most recent run (copy)
    runs/{timestamp}.html       # one standalone report per run
  board/
    index.html                  # persistent dashboard (reads board-data.json)
    board-data.json             # the board's data; only this is rewritten per run
```

See `references/` for full schemas:
- `references/spec-format.md` — spec + deterministic instruction YAML schema
- `references/actions.md` — supported actions and selector keys
- `references/selector-priority.md` — the 9-level selector priority
- `references/workflow.md` — discover → replay → analyze → heal lifecycle

---

## Local Lightpanda Docker contract

Use the already-installed local Lightpanda container. Do not substitute an in-app
browser, Chrome MCP, a Playwright-launched browser, or Lightpanda Cloud.

1. Resolve the CDP endpoint from `LIGHTPANDA_CDP_ENDPOINT`, then
   `browser.cdpEndpoint`, defaulting to `ws://127.0.0.1:9222`.
2. Verify Docker is running and the endpoint responds before discovery/replay:

   ```sh
   curl --fail --silent http://127.0.0.1:9222/json/version
   ```

3. If unavailable, start the user's existing Lightpanda Docker container with its
   CDP server bound to `0.0.0.0:9222` and port `9222` published to the host. If the
   container name or command cannot be determined locally, ask the user; never fall
   back to Chrome.
4. When the app runs on the host, configure `baseURL` with
   `http://host.docker.internal:<port>`. When it runs in Docker, attach Lightpanda to
   the same Docker network and use the app service name. `localhost` inside
   Lightpanda refers to the Lightpanda container itself.
5. Connect with Playwright using
   `chromium.connectOverCDP({ endpointURL: cdpEndpoint })`, create a new context,
   then explicitly create a page. Never call `launch()` or
   `launchPersistentContext()`.

Lightpanda has no graphical renderer. Do not request screenshots, video, headed
mode, PDFs, or Playwright graphical traces. Use the rendered DOM, accessibility
tree, current URL, console/log output, and structured assertions as evidence.

---

## Naming conventions

| Artifact | Pattern | Example |
|---|---|---|
| Spec | `specs/<id>.yaml` | `specs/create_customer.yaml` |
| Reusable | `reusable/<id>.yaml` | `reusable/login.yaml` |
| Deterministic instructions | `generated/instructions/<id>.yaml` | `generated/instructions/create_customer.yaml` |
| Generated Playwright | `generated/playwright/<id>.spec.ts` | `generated/playwright/create_customer.spec.ts` |
| Healed version | `healed/<id>.v<N>.healed.yaml` | `healed/create_customer.v2.healed.yaml` |
| Run report | `reports/runs/<timestamp>.html` | `reports/runs/2026-06-28T15-07-00.html` |

`id` is lowercase `snake_case`, unique within the project, stable across renames
(it is the key everything else references).

---

## Test specification format (intent)

A spec captures *what* to test. The Skill converts a natural-language description
into this structure. Steps may be plain strings (pre-discovery) or structured
actions (post-discovery).

```yaml
id: create_customer
name: Create Customer
profile: admin                 # which browser profile (default: admin)
requires:                      # reusable workflows run first, in order, deduped
  - login
data:                          # runtime variables available to steps
  companyName: "{{random.companyName}}"
  email: "{{random.email}}"
steps:                         # natural language (discovery will structure these)
  - Open CRM
  - Click New Customer
  - Enter company name
  - Save
expected:
  - Customer appears in list
```

After discovery the same `id` gains a deterministic instruction file (below).

---

## Deterministic instruction format (replay input)

This is the canonical, LLM-free format the replay engine executes. Each step has a
stable `id` and one `action`. Selectors follow the priority order.

```yaml
id: create_customer
name: Create Customer
profile: admin
requires:
  - login
data:
  companyName: "{{random.companyName}}"
steps:
  - id: open
    action: { goto: /customers }
  - id: new
    action:
      click: { testId: new-customer, translationKey: customers.new }
  - id: company
    action:
      fill: { testId: company-name, value: "{{companyName}}" }
  - id: save
    action:
      click: { testId: save, translationKey: common.save }
expected:
  - visible: { text: "{{companyName}}" }
```

Full grammar: `references/spec-format.md` and `references/actions.md`.

---

## Selector priority (maximum stability)

Always prefer the most stable selector available. Priority (highest first):

1. `data-testid` (`testId`) when the app actually emits it
2. Flutter `Semantics` label (`semanticsLabel`)
3. Explicit selector (`selector`)
4. Translation key (`translationKey` → resolved text via role/label)
5. Accessible `role` (+ `name`)
6. `label`
7. `placeholder`
8. `text`
9. `css`

A step may list several keys; replay uses the highest-priority one and falls back
down the list if needed. Tests should **not** depend on visible text — prefer
`testId`, `semanticsLabel`, or `translationKey`. Details:
`references/selector-priority.md`.

---

## Runtime variables

`{{...}}` placeholders are resolved at run time:

- **Static** — from `data:` or `data/test-data.yaml`: `{{static.adminEmail}}`
- **Random** — generated: `{{random.companyName}}`, `{{random.email}}`,
  `{{random.uuid}}`, `{{random.firstName}}`, `{{random.number}}`, `{{random.date}}`
- **Generated** — AI-generated realistic data (discovery/heal only): `{{ai.address}}`
- **From previous steps/tests** — `{{steps.<stepId>.<field>}}` and
  `{{vars.<name>}}` for values explicitly captured during a run

Values produced during execution are written to `data/runtime-values.json` and
become available to later steps and dependent tests.

---

## Translation support

Tests reference i18n keys, not visible strings. `config/translations.yaml` lists the
translation files and active locale:

```yaml
locale: en
translationFiles:
  - src/i18n/en.json
  - src/i18n/de.json
  - src/i18n/fr.json
```

At runtime `translationKey: common.save` resolves to `Save` (en) or `Speichern`
(de) depending on `locale`. This keeps tests locale-independent.

## Flutter web browser testing

Flutter web renders most of its UI on a canvas. Playwright can still test it through
Flutter's accessibility/semantics DOM, but the semantics layer may be disabled until
the page's `Enable accessibility` control is activated. During discovery:

1. Navigate to the configured `baseURL` in the browser.
2. Inspect the accessibility tree before choosing a selector. If Flutter exposes the
   `Enable accessibility` control, activate it once and then inspect the tree again.
3. Prefer `semanticsLabel`, accessible `role` + `name`, and stable visible text. Use
   `testId` only when the application explicitly exposes a web test id.
4. Ask the Flutter developer to add a `Semantics(label: ...)` wrapper or an explicit
   semantic role when an important control has no stable accessible name.
5. Record the successful Lightpanda action with the normal `trailblaze record` command;
   the generated artifact remains `generated/playwright/<id>.spec.ts`.

Flutter web semantics can also be enabled in the application with
`SemanticsBinding.instance.ensureSemantics()` when the app has a controlled test
entry point. Keep that app change separate from the recorded test. Do not use
Flutter widget finders, `flutter_driver`, or a mobile emulator for this browser
workflow.

---

## Browser profiles

Three isolated Lightpanda browser contexts — `admin`, `userA`, `userB` — each with
separate cookies, local storage, sessions, and authentication state
(`config/profiles.yaml`). They can run **simultaneously** for multi-user workflows.
A test selects one via `profile:`; storage state is saved per profile between runs.

---

## Execution modes

| Mode | Actor | Purpose |
|---|---|---|
| **Discover** | Codex or Claude Code | The active agent drives local Lightpanda through CDP, decides each action, and records every successful one via `trailblaze record`. |
| **Replay** | plugin (no AI) | Executes deterministic instructions through Playwright's CDP client attached to local Lightpanda. |
| **Analyze** | Codex or Claude Code | `trailblaze context <id>` writes a failure bundle; the active agent reads it and explains the cause. No changes. |
| **Auto-Heal** | Codex or Claude Code + plugin | The active agent decides a UI-only repair; `trailblaze heal` applies it, validates by replay, and versions it on success. |

Lifecycle details: `references/workflow.md`. Step-by-step agent procedures:
`references/discovery.md`, `references/healing.md`.

---

## Auto-healing rules

When replay fails, `trailblaze context <id>` collects: DOM snapshot, logs, current
URL, failed selector, and attempted action into a bundle.
**The active agent reads that bundle** and classifies the cause (selector change, renamed
button, moved element, timing, loading, layout, UI redesign, business-logic change,
or a real application bug) — no external model is called.

- If **repairable** (UI-related): create a repaired deterministic version, **validate
  it by replaying**, and only if validation passes → store it, version it, repoint the
  replay instructions, and record the change in the report.
- If **validation fails**: keep the old version, report the failure, recommend human
  review.
- **Never silently modify business assertions.** Healing is allowed only for
  UI-related repairs (selectors/timing/waits). `expected:` assertion semantics are
  immutable by the healer.

## Versioning

Every repair creates a new file: `create_customer.yaml` →
`healed/create_customer.v2.healed.yaml`. The report shows exactly what changed
(per-step diff), the healing confidence, and a recommendation.

---

## Reports

Every execution writes a standalone HTML report at
`reports/runs/{timestamp}.html`, and updates `reports/latest.html` and
`reports/index.html`. Each report includes: execution date, duration, Lightpanda
profile, environment, passed/failed/skipped counts, per-step results, logs, DOM
evidence, failed step, repaired step, healing attempts, confidence, and
recommendation.

## Persistent board

`board/index.html` is a permanent dashboard rendered from `board/board-data.json`.
Only the JSON is rewritten after each run (the HTML is not regenerated). It shows:
all tests, last execution, status, duration, profile, dependencies, reused cases,
latest report link, auto-healed tests, unstable tests, and tests requiring review.

---

## Best practices

- Prefer `testId`/`semanticsLabel`/`translationKey`; avoid asserting on raw visible text.
- Keep specs small and compose with `requires:` — no duplication.
- Treat `generated/` and `healed/` as code: review diffs, commit them.
- Re-run discovery only when intent changes; otherwise replay/heal.
- Use the DOM/AX tree during discovery and DOM/log evidence on failures; Lightpanda
  does not provide real screenshots.
- Keep business assertions in `expected:`; the healer will never touch them.

## CLI commands (run via the plugin)

Invoke as `trailblaze <command>` if installed, or as `node /path/to/trailblaze/src/cli.js
<command>`. When running from this repository, use `node src/cli.js <command>`. All
commands operate on the nearest `/ai-tests` folder; use `--root <project>` when the
target project is elsewhere.

Deterministic (no agent needed):
- `init` — scaffold `/ai-tests`
- `replay <id> [--dry-run]` — run deterministic instructions on local Lightpanda (never uses AI or Chrome)
- `codegen <id>` — (re)generate the Playwright `*.spec.ts`
- `list`, `board`

Authoring — used **by Codex or Claude Code during discovery** (the active agent supplies the decisions):
- `start <id> [--profile p] [--force]` — initialize an empty instruction file from the spec
- `record <id> --action '<json>' [--step-id s] [--capture '<json>']`
- `record <id> --goto <path> [--step-id s]` — convenience for a goto step
- `expect <id> --assert '<json>'` — append a top-level assertion

Triage & repair — used **by Codex or Claude Code** (deterministic validate+version, no AI):
- `context <id> [--dry-run]` — write a failure-context bundle for the active agent to read
- `heal <id> --step <s> --action '<json>' [--add-wait '<json>'] [--cause c] [--confidence n] [--note "…"]`

Claude Code can use the bundled slash commands under `commands/`; Codex should run the
same CLI commands directly through its shell tool.

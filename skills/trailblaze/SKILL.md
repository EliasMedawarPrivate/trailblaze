---
name: trailblaze
description: >-
  AI-assisted Playwright testing. Describe an end-to-end test in natural language;
  Trailblaze uses AI ONCE to discover the flow in a real browser, records it as a
  deterministic instruction file + a runnable Playwright test, then replays it forever
  without any LLM. AI is reserved for discovery, failure analysis, auto-healing, and
  random data generation. Use when the user wants to author, run, replay, auto-heal,
  or report on browser E2E tests under an `/ai-tests` folder.
---

# Trailblaze — AI Playwright Testing & Recording System

Trailblaze is the **source of truth** for how AI-managed Playwright tests are
specified, stored, executed, healed, and reported. The companion **plugin** (the
`trailblaze` CLI under `src/`) does the work; this Skill defines the contract.

> Core principle: **AI helps create tests, not run them.** Every successful AI
> interaction reduces future AI dependency. After the first successful discovery a
> test is fully deterministic and runs in local dev and CI without an LLM.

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
    ai-tests.config.yaml         # global config (baseURL, env, locale, AI model, dirs)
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
    playwright/                 # runnable *.spec.ts (CI-ready, no LLM)
      create_customer.spec.ts
  healed/                        # versioned auto-healed instructions (foo.v2.healed.yaml)
  data/
    test-data.yaml              # static + named test data
    runtime-values.json         # values produced during runs (transient)
  artifacts/
    screenshots/ traces/ videos/ logs/ dom/   (+ profiles/ for browser state)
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
- `references/selector-priority.md` — the 8-level selector priority
- `references/workflow.md` — discover → replay → analyze → heal lifecycle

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
    screenshot: after        # before | after | both | "<checkpoint-name>"
expected:
  - visible: { text: "{{companyName}}" }
```

Full grammar: `references/spec-format.md` and `references/actions.md`.

---

## Selector priority (maximum stability)

Always prefer the most stable selector available. Priority (highest first):

1. `data-testid` (`testId`)
2. Explicit selector (`selector`)
3. Translation key (`translationKey` → resolved text via role/label)
4. Accessible `role` (+ `name`)
5. `label`
6. `placeholder`
7. `text`
8. `css`

A step may list several keys; replay uses the highest-priority one and falls back
down the list if needed. Tests should **not** depend on visible text — prefer
`testId` or `translationKey`. Details: `references/selector-priority.md`.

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

---

## Browser profiles

Three isolated, persistent browser contexts — `admin`, `userA`, `userB` — each with
separate cookies, local storage, sessions, authentication, and browser data
(`config/profiles.yaml`). They can run **simultaneously** for multi-user workflows.
A test selects one via `profile:`; multi-user specs may drive several.

---

## Execution modes

| Mode | AI? | Purpose |
|---|---|---|
| **Discover** | yes | AI explores the UI in a real browser, executes the test, records every successful action, captures selectors/screenshots/traces, and emits deterministic instructions + a Playwright test. |
| **Replay** | **no** | Executes deterministic instructions with plain Playwright. The normal path. |
| **Analyze** | yes | Read-only: AI explains a failure (no changes). |
| **Auto-Heal** | yes | Attempts to repair a failed deterministic test, validates the repair, and versions it on success. |

Lifecycle details: `references/workflow.md`.

---

## Auto-healing rules

When replay fails, the plugin collects: screenshot, DOM snapshot, trace, logs,
current URL, failed selector, expected action — then invokes the LLM to classify the
cause (selector change, renamed button, moved element, timing, loading, layout, UI
redesign, business-logic change, or a real application bug).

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
`reports/index.html`. Each report includes: execution date, duration, browser
profile, environment, passed/failed/skipped counts, per-step results, screenshots,
traces, videos, logs, failed step, repaired step, healing attempts, confidence, and
recommendation. All artifacts are linked from the report.

## Persistent board

`board/index.html` is a permanent dashboard rendered from `board/board-data.json`.
Only the JSON is rewritten after each run (the HTML is not regenerated). It shows:
all tests, last execution, status, duration, profile, dependencies, reused cases,
latest report link, auto-healed tests, unstable tests, and tests requiring review.

---

## Best practices

- Prefer `testId`/`translationKey`; avoid asserting on raw visible text.
- Keep specs small and compose with `requires:` — no duplication.
- Treat `generated/` and `healed/` as code: review diffs, commit them.
- Re-run discovery only when intent changes; otherwise replay/heal.
- Capture screenshots at named checkpoints for meaningful reports.
- Keep business assertions in `expected:`; the healer will never touch them.

## How the plugin uses this Skill

The `trailblaze` CLI (`src/cli.js`) reads `/ai-tests`, resolves dependencies,
translations, and variables, and runs the selected mode. Commands:
`trailblaze init | discover <id> | replay <id> | analyze <id> | heal <id>`
(also surfaced as Claude Code slash commands under `commands/`).

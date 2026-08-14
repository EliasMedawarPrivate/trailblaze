# 🔥 Trailblaze

**AI browser testing & recording system.** Describe an end-to-end test in plain
English. **Codex or Claude Code** drives local Lightpanda Docker **once** over CDP to discover the flow and records it
as a deterministic, replayable Playwright test — which then replays forever **without any
LLM**. The intelligence is the active agent using local Lightpanda CDP + file tools; there is **no
external AI API and no API key** in this tool. Replay is Playwright attached to
Lightpanda over CDP; Chrome/Chromium is never launched.

Flutter web apps are supported through the same browser path: Trailblaze records
Playwright CDP actions against Flutter's exposed Semantics/accessibility DOM. Native
Android/iOS Flutter widget tests are outside this plugin.

[![CI](https://github.com/EliasMedawarPrivate/trailblaze/actions/workflows/ci.yml/badge.svg)](https://github.com/EliasMedawarPrivate/trailblaze/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

> The agent helps **create** tests, not run them. After the first successful discovery, a
> test is fully deterministic and runs in local dev and CI with zero LLM calls. Discovery,
> failure analysis, and healing are done by Codex or Claude Code using their own tools — the plugin
> never calls a model.

---

## Why

Pure AI browser agents are flexible but slow, costly, and non-deterministic. Hand-written
Playwright is reliable but tedious to author and brittle when the UI shifts. Trailblaze
combines both:

| | AI agent | Plain Playwright | **Trailblaze** |
|---|:--:|:--:|:--:|
| Author tests in natural language | ✅ | ❌ | ✅ |
| Deterministic, fast replay | ❌ | ✅ | ✅ |
| No LLM in CI | ❌ | ✅ | ✅ |
| Self-heals when selectors change | ⚠️ | ❌ | ✅ (validated + versioned) |
| Transparent, version-controlled assets | ❌ | ✅ | ✅ |

## How it works

```
 spec (intent)         DISCOVER (Codex/Claude, once)     REPLAY (no AI, always)
 specs/<id>.yaml   ─────▶  Codex/Claude drives Lightpanda, ─────▶  Playwright CDP over
 "Login, open CRM,         decides + records each step        generated/instructions/<id>.yaml
  create a customer…"      via `trailblaze record`            + a runnable *.spec.ts for CI
                                  │
                          on failure │
                     ┌──────────────┴───────────────┐
                     ▼                               ▼
        ANALYZE (Codex/Claude, read-only) AUTO-HEAL (Codex/Claude decides + plugin applies)
        `trailblaze context` →             repair UI-only → `trailblaze heal` validates
        Agent reads the bundle,            by replay → versions it (vN.healed) on success
        explains the failure               → keeps old + flags review on failure
```

**The active agent is the intelligence.** Discovery, analysis, and healing are performed by Codex or Claude Code
using local Lightpanda CDP and file tools; it persists every decision through deterministic
CLI commands. The plugin contains **no model client** — replay is deterministic
Playwright CDP against Lightpanda.

Two components:

- **Skill** (`skills/trailblaze/`) — the source of truth + the procedures that tell
  Codex or Claude Code how to discover and heal (`references/discovery.md`,
  `references/healing.md`), plus spec format, selector priority, action
  vocabulary, healing rules, and report/board formats.
- **Plugin** (`src/`, a Node/Playwright-CDP CLI + Claude Code commands) — the deterministic
  mechanics: parse specs, resolve dependencies/translations/variables, run three isolated
  browser profiles, persist recorded steps, replay, capture artifacts, validate + version
  healed repairs, and write HTML reports + a persistent board.

## Install

```bash
git clone https://github.com/EliasMedawarPrivate/trailblaze.git
cd trailblaze
npm install                 # installs Playwright's CDP client/test runner
# Start the existing local Lightpanda Docker container, then verify:
curl --fail http://127.0.0.1:9222/json/version
```

Requirements: **Node 18+** for the browser features (discover/replay/heal against a real
Lightpanda Docker). No Chrome browser installation is needed. The deterministic core and the test suite are dependency-free and also run on
Node 16. **No AI API key is needed** — the intelligence is the Codex or Claude Code agent.

### As a Claude Code plugin

This repo includes a Claude Code plugin (`.claude-plugin/plugin.json`) and a Codex skill
(`skills/trailblaze/`). Add the plugin to a Claude marketplace or install the skill for
Codex. Claude Code can use the slash commands:
`/trailblaze-init`, `/trailblaze-discover`, `/trailblaze-replay`, `/trailblaze-analyze`,
`/trailblaze-heal`. The skill can be invoked by Codex or auto-loaded when you ask Claude Code to create/run/heal browser
tests, and the active agent does the discovery/healing for you.

## Quickstart

```bash
# 1. Scaffold the contract folder in your project
trailblaze init

# Configure baseURL as host.docker.internal when the app runs on the host.
# Override the CDP endpoint with LIGHTPANDA_CDP_ENDPOINT if it is not :9222.

# 2. Describe a test in ai-tests/specs/create_customer.yaml (see examples/), then ask
#    Codex or Claude Code to discover it (the agent drives the browser and records each step):
#       /trailblaze-discover create_customer
#    Under the hood the agent runs: trailblaze start / record / expect / codegen / replay

# 3. From now on, replay deterministically — no AI, no agent:
trailblaze replay create_customer

# 4. Validate wiring without a browser at all:
trailblaze replay create_customer --dry-run

# 5. If a run fails, ask Codex or Claude Code:
#       /trailblaze-analyze create_customer   # agent reads the failure bundle, explains
#       /trailblaze-heal create_customer      # agent decides a UI fix; plugin validates+versions
```

Open `ai-tests/reports/latest.html` for the run report and `ai-tests/board/index.html`
for the persistent dashboard.

### Try the bundled example (no agent, no browser)

```bash
node src/cli.js replay create_customer --dry-run --root examples
```

This resolves the `login` dependency, generates a random company name, resolves
translation keys, simulates the steps, and writes a full report + board under
`examples/ai-tests/`. The committed `examples/` folder shows exactly what Trailblaze
produces: specs, deterministic instructions, generated `*.spec.ts`, an HTML report, and a
board.

## The `/ai-tests` folder (the contract)

```text
ai-tests/
  config/        ai-tests.config.yaml · profiles.yaml · translations.yaml
  specs/         natural-language / structured specs (intent)
  reusable/      composable workflows referenced via `requires:`
  generated/
    instructions/  deterministic replay instructions (LLM-free)
    playwright/     runnable *.spec.ts for CI
  healed/        versioned auto-healed instructions (<id>.vN.healed.yaml)
  data/          test-data.yaml · runtime-values.json
  artifacts/     logs · dom · profiles
  reports/       index.html · latest.html · runs/<timestamp>.html
  board/         index.html (reads board-data.json)
```

A developer can understand every test, dependency, report, and auto-healed change by
inspecting this directory alone. Full schemas live in
[`skills/trailblaze/references/spec-format.md`](skills/trailblaze/references/spec-format.md).

## Key features

- **Natural-language specs** → deterministic instructions → runnable Playwright code.
- **Selector priority** for maximum stability: `testId` → `selector` → `translationKey`
  → `role` → `label` → `placeholder` → `text` → `css`, with automatic fallbacks.
- **Three isolated Lightpanda contexts** (`admin`, `userA`, `userB`) with separate
  persisted storage state, sessions, and auth.
- **Reusable test cases** via `requires:` — dependencies run first, deduped, cycle-checked.
- **Runtime variables**: `{{random.*}}`, `{{static.*}}`, `{{env.*}}`, and
  `{{steps.<id>.<field>}}` captured from earlier steps/tests (seedable for reproducibility).
- **Translation support** — tests reference i18n keys, not visible text; resolved per locale.
- **Flutter web support** — use `semanticsLabel` or accessible `role` + `name` against
  the Flutter web Semantics DOM; generated and replayed tests remain Playwright.
- **Auto-healing** that only repairs UI/selectors/timing, **never** business assertions,
  and is kept only after it **validates by replaying**. Every repair is versioned with a diff.
- **Self-contained HTML reports** + a **persistent, data-driven board**.

## Execution modes

| Mode | Actor | What it does |
|---|---|---|
| `discover` | **Codex or Claude Code** | The active agent drives local Lightpanda over CDP and records a deterministic test via `start`/`record`/`expect`; then `codegen` + `replay` to validate |
| `replay` | plugin (no AI) | Runs deterministic instructions through Playwright CDP attached to local Lightpanda |
| `analyze` | **Codex or Claude Code** | `context` writes a failure bundle; the active agent reads it and explains (read-only) |
| `heal` | Codex or Claude Code + plugin | The active agent decides a UI-only fix; `heal` applies it, validates by replay, versions it |

CLI verbs the agent uses while discovering/healing: `start`, `record`, `expect`,
`context`, `heal` (all deterministic — they persist the agent's decisions and never call
a model).

## Development

```bash
node test/run.js     # zero-dependency test suite (47 tests), runs on Node 16+
```

The deterministic core (`src/core`, `src/report`, `src/runner` authoring/replay/heal/codegen,
dry-run) is fully unit- and integration-tested with no external dependencies. Live
Lightpanda paths (`src/runner/profiles.js`, `src/runner/engine.js`'s Playwright engine)
require Node 18+, Playwright, and local Lightpanda Docker. **No AI API key anywhere** — discovery/analysis/healing
are performed by Codex or Claude Code.

## Design principles

- The agent should help create tests, not execute them repeatedly.
- Tests must become deterministic after the first successful discovery.
- All generated assets are transparent, editable, and version-controlled.
- Generated Playwright tests run in local dev and CI/CD without an LLM.

## License

[MIT](./LICENSE) © 2026 Elias Medawar

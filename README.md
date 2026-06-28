# 🔥 Trailblaze

**AI Playwright Testing & Recording System.** Describe an end-to-end test in plain
English. Trailblaze uses AI **once** to discover the flow in a real browser and records
it as a deterministic, replayable Playwright test — then replays it forever **without any
LLM**. AI is reserved for the moments it actually adds value: discovery, failure analysis,
auto-healing, and random test-data generation.

[![CI](https://github.com/EliasMedawarPrivate/trailblaze/actions/workflows/ci.yml/badge.svg)](https://github.com/EliasMedawarPrivate/trailblaze/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

> AI helps **create** tests, not run them. Every successful AI interaction reduces future
> AI dependency. After the first successful discovery, a test is fully deterministic and
> runs in local dev and CI with zero LLM calls.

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
 spec (intent)            DISCOVER (AI, once)            REPLAY (no AI, always)
 specs/<id>.yaml   ─────▶  drives a real browser,  ─────▶  plain Playwright over
 "Login, open CRM,         records every action,           generated/instructions/<id>.yaml
  create a customer…"      captures selectors              + a runnable *.spec.ts for CI
                                  │
                          on failure │
                     ┌──────────────┴───────────────┐
                     ▼                               ▼
            ANALYZE (AI, read-only)         AUTO-HEAL (AI)
            explains the failure            repair UI-only → validate by replay
                                            → version it (vN.healed) on success
                                            → keep old + flag review on failure
```

Two components:

- **Skill** (`skills/trailblaze/`) — the source of truth: spec format, folder layout,
  selector priority, action vocabulary, healing rules, report/board formats.
- **Plugin** (`src/`, a Node/Playwright CLI + Claude Code commands) — the executor:
  parses specs, resolves dependencies/translations/variables, runs three isolated browser
  profiles, records discoveries, replays deterministically, captures artifacts, auto-heals
  and versions, and writes HTML reports + a persistent board.

## Install

```bash
git clone https://github.com/EliasMedawarPrivate/trailblaze.git
cd trailblaze
npm install                 # installs playwright + @anthropic-ai/sdk
npx playwright install chromium
```

Requirements: **Node 18+** for the browser/AI features (discover/replay/heal). The
deterministic core and the test suite are dependency-free and also run on Node 16.

### As a Claude Code plugin

This repo is a Claude Code plugin (`.claude-plugin/plugin.json`). Add it to a marketplace
or point Claude Code at the repo, then use the slash commands:
`/trailblaze-init`, `/trailblaze-discover`, `/trailblaze-replay`, `/trailblaze-analyze`,
`/trailblaze-heal`.

### Environment

```bash
export ANTHROPIC_API_KEY=sk-ant-...   # only needed for discover / analyze / heal
```

Replay never needs an API key.

## Quickstart

```bash
# 1. Scaffold the contract folder in your project
trailblaze init

# 2. Describe a test in ai-tests/specs/create_customer.yaml (see examples/)
#    Then let AI discover & record it (needs API key + browser):
trailblaze discover create_customer

# 3. From now on, replay deterministically — no AI:
trailblaze replay create_customer

# 4. Validate wiring without a browser at all:
trailblaze replay create_customer --dry-run

# 5. If a run fails:
trailblaze analyze create_customer   # AI explains why (read-only)
trailblaze heal create_customer      # AI repairs UI-only, validates, versions it
```

Open `ai-tests/reports/latest.html` for the run report and `ai-tests/board/index.html`
for the persistent dashboard.

### Try the bundled example (no API key, no browser)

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
  artifacts/     screenshots · traces · videos · logs · dom · profiles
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
- **Three isolated browser profiles** (`admin`, `userA`, `userB`) with separate cookies,
  storage, sessions, and auth — runnable simultaneously for multi-user flows.
- **Reusable test cases** via `requires:` — dependencies run first, deduped, cycle-checked.
- **Runtime variables**: `{{random.*}}`, `{{static.*}}`, `{{env.*}}`, and
  `{{steps.<id>.<field>}}` captured from earlier steps/tests (seedable for reproducibility).
- **Translation support** — tests reference i18n keys, not visible text; resolved per locale.
- **Auto-healing** that only repairs UI/selectors/timing, **never** business assertions,
  and is kept only after it **validates by replaying**. Every repair is versioned with a diff.
- **Self-contained HTML reports** + a **persistent, data-driven board**.

## Execution modes

| Mode | AI? | What it does |
|---|:--:|---|
| `discover` | yes | AI explores the UI and records a deterministic test + Playwright code |
| `replay` | **no** | Runs deterministic instructions with plain Playwright (the normal path) |
| `analyze` | yes | Read-only: explains a failure |
| `heal` | yes | Repairs a failed test (UI only), validates by replay, versions it |

## Development

```bash
node test/run.js     # zero-dependency test suite (40 tests), runs on Node 16+
```

The deterministic core (`src/core`, `src/report`, dry-run replay, codegen) is fully unit-
and integration-tested. Live browser/AI paths (`src/runner/profiles.js`, `discover`,
`heal`, `analyze`) require Node 18+, Playwright, and an API key.

## Design principles

- AI should help create tests, not execute them repeatedly.
- Tests must become deterministic after the first successful discovery.
- All generated assets are transparent, editable, and version-controlled.
- Generated Playwright tests run in local dev and CI/CD without an LLM.

## License

[MIT](./LICENSE) © 2026 Elias Medawar

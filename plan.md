# Trailblaze — AI Playwright Testing & Recording System

## Context

`instruction.md` specifies an AI-powered E2E testing system: users describe tests in
natural language, AI **discovers** the flow once by driving a browser, and the system
then **replays** it deterministically with plain Playwright — no LLM in the normal path.
AI is reserved for discovery, failure analysis, auto-healing, and random data generation.

The deliverable is two coupled pieces packaged as a **Claude Code plugin + Skill**:

- **Skill** (`SKILL.md`) = source of truth: spec format, folder layout, naming, workflow,
  selector priority, action vocabulary, file schemas, best practices.
- **Plugin** (Node/Playwright runner + Claude Code commands) = the executor: parse specs,
  resolve dependencies/translations/variables, run 3 isolated browser profiles, record
  first runs, generate deterministic instructions + Playwright code, replay, capture
  artifacts, auto-heal+version, and emit HTML reports + a persistent board.

**Name chosen:** `Trailblaze` (AI blazes the trail in discovery; replay follows it, no AI).
**Publish:** new **public** GitHub repo under account `EliasMedawarPrivate`, MIT licensed.
**Depth:** full deterministic core runnable now; AI features wired behind a clean
integration layer (`src/ai/`) with example prompts.

### Environment constraints found
- `node v16.15.1`, `npm 8`, `git 2.50`, `gh 2.88` (authed as `EliasMedawarPrivate`, `repo`+`workflow` scopes).
- Current Playwright & `@anthropic-ai/sdk` need **Node 18+**. → Document Node 18+ as the
  runtime requirement; keep the **validation suite dependency-free and Node-16-runnable**
  so the result can be verified in this environment without installing browsers.
- Repo is NOT a git repo yet → `git init` during execution.

---

## Target repository layout

```
trailblaze/
  README.md                 # what it is, install, quickstart, commands, architecture
  LICENSE                   # MIT (year 2026, holder: Elias Medawar)
  plan.md                   # copy of this plan (goal requires a repo plan.md)
  package.json              # bin: trailblaze -> src/cli.js; engines node>=18; scripts
  .gitignore                # node_modules, ai-tests/artifacts, ai-tests/reports/runs, .env
  .claude-plugin/
    plugin.json             # Claude Code plugin manifest (name, version, commands, skills)
  skills/trailblaze/
    SKILL.md                # THE SPEC — source of truth (with frontmatter name/description)
    references/
      spec-format.md        # canonical YAML schema for specs + deterministic instructions
      actions.md            # supported actions (goto/click/fill/expect/...) + selector keys
      selector-priority.md  # the 8-level priority + rationale
      workflow.md           # discover -> replay -> analyze -> heal lifecycle
  commands/
    trailblaze-init.md      # scaffold /ai-tests in the current project
    trailblaze-discover.md  # AI discovery of a spec
    trailblaze-replay.md    # deterministic replay
    trailblaze-analyze.md   # AI failure explanation
    trailblaze-heal.md      # AI auto-heal + validate + version
  src/
    cli.js                  # arg parsing -> dispatch to commands (init/discover/replay/analyze/heal/report/board)
    util/
      log.js                # tiny logger
      yaml.js               # minimal YAML load/dump (no dep) OR thin wrapper if dep added
      fs.js                 # path + ensure-dir + json helpers
    core/
      config.js             # load config/ai-tests.config.yaml, profiles.yaml, translations.yaml
      spec.js               # parse + validate spec; defaults; error reporting
      resolver.js           # resolve `requires` (reusable) into an ordered execution chain
      variables.js          # runtime var engine: static, {{random.*}}, generated, prev-test returns
      translations.js       # load i18n files, resolve translationKey -> text per locale
      selectors.js          # selector-priority -> a normalized locator descriptor
      versioning.js         # healed file naming (foo -> foo.v2.healed.yaml) + diff summary
    runner/
      profiles.js           # 3 isolated persistent contexts (admin/userA/userB), parallel-capable
      replay.js             # deterministic step executor over Playwright (+ --dry-run simulator)
      discover.js           # discovery mode: AI plans actions, records successful ones -> instructions+code
      heal.js               # collect failure context -> AI repair -> validate -> version
      analyze.js            # AI failure explanation (read-only)
      codegen.js            # emit a runnable *.spec.ts Playwright file from deterministic instructions
      artifacts.js          # screenshots/traces/videos/dom/console/network capture + linking
    report/
      report.js             # per-run standalone HTML + latest.html + index.html
      board.js              # board-data.json updater + board/index.html (data-driven, not regenerated)
      templates.js          # self-contained HTML templates (inline CSS/JS, no external assets)
    ai/
      client.js             # Anthropic SDK wrapper; model from config; graceful no-key error
      prompts.js            # prompts for discover / heal / analyze / data-gen
  examples/ai-tests/        # a complete worked example tree (config, specs, reusable, one recorded instruction + generated test + a sample report/board)
  test/
    run.js                  # zero-dependency test runner (Node 16 compatible)
    *.test.js               # unit tests for variables, translations, selectors, spec, resolver, report, board, versioning
    e2e-dryrun.test.js      # end-to-end wiring test using replay --dry-run on the example spec
```

> The `/ai-tests/` tree from the spec is what the plugin *creates/operates on inside a
> user's project*. We ship a populated copy under `examples/ai-tests/` and the
> `trailblaze-init` command scaffolds a fresh one.

---

## Design decisions

- **Spec → deterministic instructions → Playwright code** are three artifacts:
  `specs/*.yaml` (human/NL-derived) → `generated/instructions/*.yaml` (deterministic, replay
  input) → `generated/playwright/*.spec.ts` (CI-runnable, no LLM).
- **Selector descriptor** is a normalized object `{ kind, value, fallbacks[] }` produced by
  `selectors.js` from the priority list (testId → selector → translationKey → role → label →
  placeholder → text → css). `replay.js` and `codegen.js` both consume it → single source of
  selection logic.
- **Variables**: `variables.js` exposes `resolve(str, scope)` expanding `{{...}}`:
  `{{random.companyName}}`, `{{random.email}}`, `{{static.X}}`, and `{{steps.<id>.<field>}}`
  for values returned by earlier steps/tests. A seedable RNG keeps `--dry-run` reproducible.
- **Profiles**: `launchPersistentContext` with a per-profile `userDataDir`
  (`artifacts/profiles/<name>`); `discover/replay` accept `--profile`; multi-user flows can
  open several contexts in one run.
- **Auto-heal contract**: only UI-selector/timing repairs; business `expected:` assertions are
  never modified (enforced in `heal.js` by diffing assertion nodes and rejecting changes).
  Successful repair → new `*.vN.healed.yaml`, replay instructions repointed, report shows diff +
  confidence + recommendation. Failed validation → keep old, flag "requires review".
- **AI layer** isolated in `src/ai/`; everything else runs with zero AI. Missing API key
  produces a clear actionable error only for `discover/heal/analyze`.
- **Reports/Board** are fully self-contained HTML (inline CSS/JS). Board is data-driven:
  only `board-data.json` is rewritten per run; `board/index.html` reads it.
- **No heavy deps if avoidable**: hand-rolled minimal YAML + zero-dep test runner so the
  deterministic core + validation run on Node 16 here. Playwright + Anthropic SDK are
  declared as deps but only needed for live browser/AI (Node 18+).

---

## Implementation phases

**Phase 0 — Repo init & scaffold**
- `git init`; create dir tree, `package.json` (bin `trailblaze`, engines node>=18, scripts
  `test`, `init`, `replay`, etc.), `.gitignore`, `LICENSE` (MIT), copy this plan to `plan.md`.

**Phase 1 — Skill (source of truth)**
- Write `skills/trailblaze/SKILL.md` + `references/*` documenting spec format, folder
  structure, naming, selector priority, action vocabulary, execution modes, healing,
  versioning, report/board formats, best practices. This is the contract for everything else.

**Phase 2 — Core libraries**
- `util/*`, `core/{config,spec,resolver,variables,translations,selectors,versioning}.js`.
- Pure, dependency-light, unit-testable.

**Phase 3 — Runner**
- `runner/{profiles,replay,codegen,artifacts}.js` (deterministic path, incl. `--dry-run`).
- `runner/{discover,heal,analyze}.js` + `ai/{client,prompts}.js` (AI path behind the layer).

**Phase 4 — Reporting & board**
- `report/{report,board,templates}.js`: per-run HTML, latest/index, `board-data.json` + board UI.

**Phase 5 — CLI & Claude Code commands**
- `src/cli.js` dispatch; `commands/*.md` slash-command wrappers; `.claude-plugin/plugin.json`.

**Phase 6 — Example project**
- Populate `examples/ai-tests/` with config, a couple of specs, a reusable login, one
  recorded deterministic instruction, a generated `.spec.ts`, and a sample report + board.

**Phase 7 — Docs**
- `README.md`: pitch, architecture diagram (ASCII), install (plugin + npm), quickstart,
  command reference, Node-18 note, MIT badge.

**Phase 8 — Validation** (see below). Fix until green.

**Phase 9 — Publish**
- `git add -A` → commit → `gh repo create EliasMedawarPrivate/trailblaze --public --source . --push`.
- Verify the repo URL; report it back.

---

## Validation (how the result is proven)

Runnable in THIS environment (Node 16, no browser, no API key):

1. **Unit tests** via `node test/run.js` (zero-dep runner):
   - `variables`: `{{random.*}}` seeded → deterministic; `{{steps.x.y}}` resolves; unknown var errors.
   - `translations`: key → text per locale; missing key falls back/throws per config.
   - `selectors`: each priority level → correct descriptor; fallback ordering.
   - `spec`: valid spec parses; invalid spec yields precise errors; defaults applied.
   - `resolver`: `requires: [login, onboarding]` → correct deduped ordered chain; cycle detected.
   - `versioning`: `create_customer.yaml` → `create_customer.v2.healed.yaml`; diff summary correct.
   - `report`/`board`: generators emit non-empty valid HTML / parseable `board-data.json`.
2. **End-to-end dry-run** (`test/e2e-dryrun.test.js` / `trailblaze replay <spec> --dry-run`):
   resolves the example spec + deps + vars + translations → simulates steps → writes a run
   report, updates `latest.html`/`index.html` and `board-data.json`. Asserts files exist,
   report lists steps, board reflects the run. Proves full wiring without a live browser.
3. **codegen smoke**: generated `*.spec.ts` is syntactically valid TS/JS (parse-check) and
   contains expected locator calls for the example instructions.
4. **CLI smoke**: `node src/cli.js --help`, `trailblaze init` into a temp dir creates the
   full `/ai-tests` tree matching the spec.

Requires Node 18+ / a browser / an API key (documented, run by user later, NOT in this env):
- `trailblaze discover <spec> --profile admin` (live AI + browser recording).
- `trailblaze replay <spec> --profile admin` (real Playwright execution).
- `trailblaze heal <spec>` (live repair) and `analyze`.
- `npx playwright test` on generated specs in CI.

Acceptance: phases 0–9 complete; all in-env validations green; public repo pushed with MIT
license, README, and a clean working example; plan.md present in the repo.

---

## Notes / risks
- Hand-rolled YAML is intentionally minimal (covers the spec's structures); README documents
  the supported subset. Can swap to `yaml` dep later without changing call sites (`util/yaml.js`).
- Live Playwright not exercised here due to Node 16 + no browser; covered by the
  dry-run simulator + documented manual steps so nothing ships unverifiable.

## Revision — Claude Code IS the AI layer (no external API)

Per follow-up: the tests run **inside Claude Code**, and discovery/analysis/healing are
performed by the **Claude Code agent itself** using its own browser + file tools — there
is **no Anthropic API client and no API key** in the plugin. Changes applied:

- Removed the `@anthropic-ai/sdk` dependency and the entire `src/ai/` layer; removed the
  automated `discover.js` driver and the now-dead `ai:` config block.
- The Skill teaches Claude *how* to discover/heal (new `references/claude-discovery.md`
  and `references/claude-healing.md`), uses `${CLAUDE_PLUGIN_ROOT}` paths, and declares
  `allowed-tools` in frontmatter (confirmed against Claude Code docs).
- The plugin exposes deterministic primitives the agent drives: `start` / `record` /
  `expect` (authoring during discovery), `context` (write a failure bundle for the agent
  to read), and `heal --step --action …` (apply a Claude-decided UI-only fix, validate by
  replay, version it). Replay / codegen / reports / board are unchanged and AI-free.
- Slash commands rewritten to instruct Claude to do the work with its own tools.
- Tests updated/extended → **44 passing**: added `authoring.test.js`; heal/versioning
  tests use the new decision shape; spec validation now allows free-text `expected:` in
  specs; `resolver.makeLoader` prefers deterministic instructions for execution.

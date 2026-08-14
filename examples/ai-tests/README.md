# ai-tests

This folder is managed by **Trailblaze**. It is the single source of truth for the
project's AI-assisted browser tests, including Flutter web apps.

- `specs/` — natural-language / structured test specifications (intent)
- `reusable/` — composable workflows referenced via `requires:`
- `generated/instructions/` — deterministic replay instructions (LLM-free)
- `generated/playwright/` — runnable `*.spec.ts` that connect to local Lightpanda over CDP
- `healed/` — versioned auto-healed instructions
- `reports/` — per-run HTML reports + history (`index.html`, `latest.html`)
- `board/` — persistent dashboard (open `board/index.html`)
- `artifacts/` — logs, DOM snapshots, and per-profile storage state
- `data/` — static test data + runtime values
- `config/` — configuration, profiles, translations

Discovery and healing are performed by **Claude Code** (its browser + file tools) — not
by any AI API in the tool. Claude persists each decision through deterministic commands.
Replay never uses AI or launches Chrome. It connects to local Lightpanda Docker at
`browser.cdpEndpoint` (or `LIGHTPANDA_CDP_ENDPOINT`).

```bash
# Discovery (ask Claude Code): /trailblaze-discover <id>
#   Claude runs, under the hood:
trailblaze start <id>                       # init instruction file from the spec
trailblaze record <id> --action '<json>'    # one per recorded step
trailblaze expect <id> --assert '<json>'    # business assertions
trailblaze codegen <id>                     # emit Playwright *.spec.ts

# Deterministic (no agent):
trailblaze replay <id>                      # Playwright CDP -> local Lightpanda
trailblaze replay <id> --dry-run            # simulate (no browser) to validate wiring

# Triage & repair (ask Claude Code): /trailblaze-analyze <id>, /trailblaze-heal <id>
trailblaze context <id>                     # write a failure bundle for Claude to read
trailblaze heal <id> --step <s> --action '<json>'   # Claude's UI fix; validated+versioned
```

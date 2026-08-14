# Lifecycle: discover → replay → analyze → heal

The actor for discover/analyze/heal is **Codex or Claude Code** (local Lightpanda CDP + file tools). The
plugin provides deterministic persistence, replay, validation, versioning, reporting.
There is no external LLM API anywhere in the tool.

```
                 ┌─────────────┐
 spec (intent)   │  DISCOVER   │  Codex/Claude drives local Lightpanda over CDP,
 specs/<id>.yaml │ (agent,1×)  │  records every successful one via `trailblaze record`.
                 └──────┬──────┘
                        │ emits (via the plugin)
                        ▼
        generated/instructions/<id>.yaml   (deterministic, LLM-free)
        generated/playwright/<id>.spec.ts  (CI-runnable)
                        │
                        ▼
                 ┌─────────────┐
                 │   REPLAY    │  Playwright CDP → Lightpanda. No LLM or Chrome.
                 │  (no AI)    │  Runs reusable `requires` first, resolves
                 └──────┬──────┘  translations + variables, captures artifacts.
                        │
              pass ◄────┴────► fail
               │                │
               ▼                ▼
          report+board    ┌─────────────┐   ┌─────────────┐
                          │   ANALYZE   │   │  AUTO-HEAL  │
                          │ (agent,RO)  │   │  (agent)    │
                          └──────┬──────┘   └──────┬──────┘
              `trailblaze context`→ agent    agent decides UI fix →
              reads bundle, explains         `trailblaze heal` applies,
              (no changes)                   validates by replay, versions
                                             (keeps old + flags review on fail)
```

## Discover (Codex or Claude Code) — see `discovery.md`

1. Read the spec; `trailblaze start <id>` to init the instruction file.
2. Verify local Lightpanda Docker, connect with Playwright `connectOverCDP`, and
   drive the app from that page. Never launch or fall back to Chrome. Flutter web
   apps use the same CDP path; expose/enable the Flutter Semantics tree first when
   the accessibility DOM is empty.
3. For each natural-language step: observe the page, choose the highest-stability
   selector per `selector-priority.md`, perform the action, and on success record it
   with `trailblaze record <id> --action '<json>'`.
4. Add structured assertions with `trailblaze expect`.
5. `trailblaze codegen <id>` then `trailblaze replay <id>` to validate determinism.
   For Flutter web, the generated artifact is still a Playwright `*.spec.ts` file.
6. The plugin writes the report and updates the board.

## Replay (no AI)

1. Load `generated/instructions/<id>.yaml` (or the latest healed version).
2. Resolve `requires:`, translations, and variables; connect to local Lightpanda
   and create the isolated profile context.
3. Execute each step deterministically; capture artifacts; assert.
4. Write a report and update the board. **No LLM is contacted.**

`--dry-run` simulates step execution (no Lightpanda connection) to validate wiring, reports, and
the board without a live environment.

## Analyze (Codex or Claude Code, read-only)

1. `trailblaze context <id>` runs replay and writes a failure bundle to
   `artifacts/failures/<id>.json` (DOM, logs, URL, failed
   selector, attempted action).
2. The active agent reads the bundle and the DOM/AX evidence and explains the likely cause.
   No file changes.

## Auto-Heal (Codex or Claude Code + plugin) — see `healing.md`

1. Get the failure bundle (Analyze).
2. The active agent classifies the cause and decides a **UI-only** repair (new selector / wait).
   If it looks like a real application bug or business-logic change → do NOT heal;
   recommend human review.
3. `trailblaze heal <id> --step <s> --action '<json>'` builds a candidate (never
   touching `expected:`), **validates by replaying it**, and on success saves
   `healed/<id>.v<N>.healed.yaml` (replay auto-loads the latest healed version) with
   the diff, cause, confidence, and note.
4. On validation failure: the old version is kept; report failure; recommend review.

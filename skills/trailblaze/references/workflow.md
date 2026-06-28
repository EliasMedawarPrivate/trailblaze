# Lifecycle: discover → replay → analyze → heal

```
                 ┌─────────────┐
 spec (intent)   │  DISCOVER   │  AI drives a real browser, executes the test,
 specs/<id>.yaml │  (AI once)  │  records every successful action + selectors,
                 └──────┬──────┘  captures screenshots/traces.
                        │ emits
                        ▼
        generated/instructions/<id>.yaml   (deterministic, LLM-free)
        generated/playwright/<id>.spec.ts  (CI-runnable)
                        │
                        ▼
                 ┌─────────────┐
                 │   REPLAY    │  Plain Playwright. No LLM. The normal path.
                 │  (no AI)    │  Runs reusable `requires` first, resolves
                 └──────┬──────┘  translations + variables, captures artifacts.
                        │
              pass ◄────┴────► fail
               │                │
               ▼                ▼
          report+board    ┌─────────────┐   ┌─────────────┐
                          │   ANALYZE   │   │  AUTO-HEAL  │
                          │  (AI, RO)   │   │   (AI)      │
                          └──────┬──────┘   └──────┬──────┘
                       explains failure     repair → validate by replay
                       (no changes)         → version + repoint (on success)
                                            → keep old + flag review (on fail)
```

## Discover

1. Load config, profile, translations, variables.
2. Launch Playwright with the selected persistent profile.
3. Run any `requires:` (reusable) first.
4. Use the LLM to understand the UI and choose elements for each natural-language
   step; execute the action; on success, record the deterministic action with the
   highest-stability selector (+ fallbacks) per `selector-priority.md`.
5. Capture screenshots, traces, DOM as configured.
6. Assert `expected:`; only a fully-passing discovery is recorded.
7. Emit `generated/instructions/<id>.yaml` and `generated/playwright/<id>.spec.ts`.
8. Write a report and update the board.

## Replay (no AI)

1. Load `generated/instructions/<id>.yaml` (or the latest healed version).
2. Resolve `requires:`, translations, variables; launch the profile.
3. Execute each step deterministically; capture artifacts; assert.
4. Write a report and update the board. **No LLM is contacted.**

`--dry-run` simulates step execution (no browser) to validate wiring, reports, and
the board without a live environment.

## Analyze (AI, read-only)

On a failed run, gather failure context (screenshot, DOM, trace, logs, URL, failed
selector, expected action) and ask the LLM to explain the likely cause. Produces a
human-readable explanation only — no file changes.

## Auto-Heal (AI)

1. Gather the same failure context as Analyze.
2. Ask the LLM to classify the cause and propose a UI-only repair (selectors/timing).
3. Build a candidate healed instruction file — **never touching `expected:`**.
4. Validate by replaying the candidate.
5. On success: save `healed/<id>.v<N>.healed.yaml`, repoint replay to it, record the
   diff + confidence + recommendation in the report.
6. On failure: keep the old version, report failure, recommend human review.

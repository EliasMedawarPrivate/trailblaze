# Lightpanda discovery procedure for Codex and Claude Code

The active agent is the intelligence. It observes the UI, chooses selectors, and
persists each decision through the deterministic CLI. The plugin never calls an AI
API.

Run the CLI as `trailblaze <command>` when installed, or as
`node /path/to/trailblaze/src/cli.js <command>`. Add `--root <projectRoot>` when the
target project is not the current working directory.

## Preconditions

- An `/ai-tests` folder exists; run `trailblaze init` if needed.
- A spec exists at `specs/<id>.yaml` or `reusable/<id>.yaml`. If the user supplied
  only a natural-language description, write the spec using `spec-format.md`.
- The local Lightpanda Docker CDP endpoint responds at
  `browser.cdpEndpoint` (or `LIGHTPANDA_CDP_ENDPOINT`). Verify its HTTP
  `/json/version` endpoint before starting. Do not use Chrome as a fallback.
- The app is reachable from inside the Lightpanda container at `baseURL`. For an
  app running on the host, use `host.docker.internal`, not `localhost`.
- For Flutter web, expose the browser Semantics/accessibility tree. If necessary,
  activate the page's `Enable accessibility` control before recording actions.
- Any `requires:` dependencies have already been discovered.

## Discover and record

1. Initialize the deterministic instruction file:

   ```sh
   trailblaze start <id>
   ```

2. Connect Playwright to local Lightpanda with
   `chromium.connectOverCDP({ endpointURL })`, then explicitly create a context and
   page. Read the accessibility tree/DOM, perform each action, and confirm that it
   succeeds. Never call `launch`/`launchPersistentContext`, use an in-app/Chrome
   browser tool, or switch to Lightpanda Cloud. For Flutter web, inspect the
   Semantics tree after enabling it when necessary.

3. Choose selectors in the priority from `selector-priority.md`: `testId` when the
   app emits it, Flutter `semanticsLabel`, explicit selectors, translation keys,
   accessible roles, labels, placeholders, text, then CSS. Include a stable
   fallback when useful.

4. Record one successful action per step:

   ```sh
   trailblaze record <id> --step-id open --goto /customers
   trailblaze record <id> --step-id submit \
     --action '{"click":{"semanticsLabel":"Sign in","role":"button"}}'
   ```

5. Use runtime variables for data and credentials. Declare secrets as environment
   references such as `{{env.APP_PASSWORD}}`; never write a real password, token,
   or session cookie into a spec, instruction file, generated test, or report.

6. Record structured business assertions:

   ```sh
   trailblaze expect <id> --assert '{"visible":{"text":"Welcome"}}'
   ```

7. Generate and validate the deterministic Lightpanda test:

   ```sh
   trailblaze codegen <id>
   trailblaze replay <id>
   ```

   Use `trailblaze replay <id> --dry-run` only to validate wiring when the local
   Lightpanda service is temporarily unavailable; it does not count as live test
   validation. If live replay fails, repair the action and replay again.

## Handoff

Report the instruction file, generated `generated/playwright/<id>.spec.ts`, latest
report, board, Lightpanda endpoint, and replay status. Future executions use
`trailblaze replay`; no agent or Chrome browser is needed.

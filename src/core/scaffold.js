'use strict';

const path = require('path');
const fsu = require('../util/fs');
const board = require('../report/board');

// Create the /ai-tests folder structure inside a project root. Idempotent: it
// only writes files that don't already exist (never clobbers user content).
function init(projectRoot) {
  const root = path.join(projectRoot, 'ai-tests');
  const dirs = [
    'config',
    'specs',
    'reusable',
    'generated/instructions',
    'generated/playwright',
    'healed',
    'data',
    'artifacts/logs',
    'artifacts/dom',
    'artifacts/profiles',
    'reports/runs',
    'board',
  ];
  for (const d of dirs) fsu.ensureDir(path.join(root, d));

  const writeIfAbsent = (rel, content) => {
    const p = path.join(root, rel);
    if (!fsu.exists(p)) fsu.writeText(p, content);
    return p;
  };

  writeIfAbsent('config/ai-tests.config.yaml', CONFIG);
  writeIfAbsent('config/profiles.yaml', PROFILES);
  writeIfAbsent('config/translations.yaml', TRANSLATIONS);
  writeIfAbsent('data/test-data.yaml', TEST_DATA);
  writeIfAbsent('README.md', README);

  // seed an empty board so the dashboard opens immediately
  const boardData = path.join(root, 'board', 'board-data.json');
  if (!fsu.exists(boardData)) {
    fsu.writeJSON(boardData, { updatedAt: null, tests: [] });
    fsu.writeText(path.join(root, 'board', 'board-data.js'), 'window.__BOARD__ = { "updatedAt": null, "tests": [] };\n');
    fsu.writeText(path.join(root, 'board', 'index.html'), board.renderBoardShell());
  }

  return root;
}

const CONFIG = `# Trailblaze configuration
# Lightpanda runs in Docker. Use host.docker.internal for an app on the host,
# or a Docker network service name when the app is containerized too.
baseURL: "http://host.docker.internal:3000"
environment: local
locale: en
defaultProfile: admin
browser:
  provider: lightpanda
  cdpEndpoint: "ws://127.0.0.1:9222"
timeouts:
  action: 15000
  navigation: 30000
artifacts:
  screenshots: false
  video: false
  trace: false
# No AI/model config: discovery & healing are performed by Codex or Claude Code,
# not by an API call from this tool. Replay never uses AI.
`;

const PROFILES = `# Three isolated Lightpanda BrowserContexts. Storage state is saved
# per profile between runs under artifacts/profiles/.
profiles:
  admin:
    description: "Administrator account"
    storageDir: artifacts/profiles/admin
    viewport: { width: 1440, height: 900 }
  userA:
    description: "Standard user A"
    storageDir: artifacts/profiles/userA
  userB:
    description: "Standard user B"
    storageDir: artifacts/profiles/userB
`;

const TRANSLATIONS = `# Translation files used to resolve translationKey -> localized text.
locale: en
fallbackLocale: en
onMissingKey: warn   # error | warn | passthrough
translationFiles:
  - src/i18n/en.json
  - src/i18n/de.json
`;

const TEST_DATA = `# Static test data. Reference as {{static.<key>}}; {{env.X}} reads process.env.
static:
  adminEmail: "admin@example.com"
  adminPassword: "{{env.ADMIN_PASSWORD}}"
`;

const README = `# ai-tests

This folder is managed by **Trailblaze**. It is the single source of truth for the
project's AI-assisted browser tests, including Flutter web apps.

- \`specs/\` — natural-language / structured test specifications (intent)
- \`reusable/\` — composable workflows referenced via \`requires:\`
- \`generated/instructions/\` — deterministic replay instructions (LLM-free)
- \`generated/playwright/\` — runnable \`*.spec.ts\` that connect to Lightpanda over CDP
- \`healed/\` — versioned auto-healed instructions
- \`reports/\` — per-run HTML reports + history (\`index.html\`, \`latest.html\`)
- \`board/\` — persistent dashboard (open \`board/index.html\`)
- \`artifacts/\` — logs, DOM snapshots, and per-profile storage state
- \`data/\` — static test data + runtime values
- \`config/\` — configuration, profiles, translations

Discovery and healing are performed by **Codex or Claude Code** through local
Lightpanda CDP and file tools — not by any AI API in the tool. The active agent
persists each decision through deterministic commands.
Replay never uses AI and never launches Chrome. It connects to the local Lightpanda
Docker service at \`browser.cdpEndpoint\` (or \`LIGHTPANDA_CDP_ENDPOINT\`).

\`\`\`bash
# Discovery (ask Codex or Claude Code): use the shared skill or slash command.
#   The active agent runs, under the hood:
trailblaze start <id>                       # init instruction file from the spec
trailblaze record <id> --action '<json>'    # one per recorded step
trailblaze expect <id> --assert '<json>'    # business assertions
trailblaze codegen <id>                     # emit Playwright *.spec.ts

# Deterministic (no agent):
trailblaze replay <id>                      # Playwright CDP -> local Lightpanda
trailblaze replay <id> --dry-run            # simulate (no Lightpanda) to validate wiring

# Triage & repair (ask Codex or Claude Code): context, then heal
trailblaze context <id>                     # write a failure bundle for the agent to read
trailblaze heal <id> --step <s> --action '<json>'   # agent's UI fix; validated+versioned
\`\`\`
`;

module.exports = { init };

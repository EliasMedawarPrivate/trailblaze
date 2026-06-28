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
    'artifacts/screenshots',
    'artifacts/traces',
    'artifacts/videos',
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
baseURL: "http://localhost:3000"
environment: local
locale: en
defaultProfile: admin
timeouts:
  action: 15000
  navigation: 30000
ai:
  model: claude-opus-4-8   # used ONLY by discover/analyze/heal
  maxTokens: 4096
artifacts:
  video: false
  trace: true
`;

const PROFILES = `# Three isolated, persistent browser profiles.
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
project's AI-assisted Playwright tests.

- \`specs/\` — natural-language / structured test specifications (intent)
- \`reusable/\` — composable workflows referenced via \`requires:\`
- \`generated/instructions/\` — deterministic replay instructions (LLM-free)
- \`generated/playwright/\` — runnable \`*.spec.ts\` for CI
- \`healed/\` — versioned auto-healed instructions
- \`reports/\` — per-run HTML reports + history (\`index.html\`, \`latest.html\`)
- \`board/\` — persistent dashboard (open \`board/index.html\`)
- \`artifacts/\` — screenshots, traces, videos, logs, DOM snapshots, profiles
- \`data/\` — static test data + runtime values
- \`config/\` — configuration, profiles, translations

Common commands:

\`\`\`bash
trailblaze discover <id>     # AI records a deterministic test (needs API key + browser)
trailblaze replay <id>       # deterministic, no AI
trailblaze replay <id> --dry-run   # simulate (no browser) to validate wiring
trailblaze analyze <id>      # AI explains a failure
trailblaze heal <id>         # AI repairs a failed test, validates + versions it
\`\`\`
`;

module.exports = { init };

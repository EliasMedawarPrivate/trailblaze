'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const fsu = require('../src/util/fs');
const scaffold = require('../src/core/scaffold');
const configMod = require('../src/core/config');

test('scaffold: init creates the full /ai-tests tree and is idempotent', () => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'trailblaze-init-'));
  const root = scaffold.init(proj);

  const expected = [
    'config/ai-tests.config.yaml',
    'config/profiles.yaml',
    'config/translations.yaml',
    'data/test-data.yaml',
    'README.md',
    'board/index.html',
    'board/board-data.json',
    'specs',
    'reusable',
    'generated/instructions',
    'generated/playwright',
    'healed',
    'artifacts/screenshots',
    'reports/runs',
  ];
  for (const rel of expected) ok(fsu.exists(path.join(root, rel)), `missing ${rel}`);

  // config is discoverable + parses with defaults merged
  const ctx = configMod.load(configMod.findRoot(proj));
  eq(ctx.config.defaultProfile, 'admin');
  ok(ctx.profiles.admin && ctx.profiles.userA && ctx.profiles.userB);

  // idempotent: running again does not throw and preserves user edits
  fsu.writeText(path.join(root, 'specs', 'mine.yaml'), 'id: mine\nsteps:\n  - x\n');
  scaffold.init(proj);
  ok(fsu.exists(path.join(root, 'specs', 'mine.yaml')));
});

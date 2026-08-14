'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const profiles = require('../src/runner/profiles');

test('profiles: connects to local Lightpanda over CDP without launching Chrome', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'trailblaze-lightpanda-'));
  const calls = [];
  const context = {
    async newPage() {
      calls.push(['newPage']);
      return { kind: 'lightpanda-page' };
    },
    async storageState(opts) {
      calls.push(['storageState', opts]);
    },
    async close() {
      calls.push(['context.close']);
    },
  };
  const browser = {
    async newContext(opts) {
      calls.push(['newContext', opts]);
      return context;
    },
    async close() {
      calls.push(['browser.close']);
    },
  };
  const chromium = {
    async connectOverCDP(opts) {
      calls.push(['connectOverCDP', opts]);
      return browser;
    },
  };
  const ctx = {
    root,
    config: {
      browser: { provider: 'lightpanda', cdpEndpoint: 'ws://127.0.0.1:9333' },
      timeouts: { navigation: 1234 },
    },
    profiles: {
      admin: { storageDir: 'artifacts/profiles/admin', viewport: { width: 800, height: 600 } },
    },
  };

  const session = await profiles.launch(ctx, 'admin', { chromium });
  eq(session.browser, 'lightpanda');
  eq(session.cdpEndpoint, 'ws://127.0.0.1:9333');
  eq(calls[0], ['connectOverCDP', { endpointURL: 'ws://127.0.0.1:9333', timeout: 1234 }]);
  eq(calls[1], ['newContext', { viewport: { width: 800, height: 600 } }]);
  ok(!calls.some(([name]) => name === 'launch' || name === 'launchPersistentContext'));

  await session.close();
  ok(calls.some(([name]) => name === 'storageState'));
  ok(calls.some(([name]) => name === 'context.close'));
  ok(calls.some(([name]) => name === 'browser.close'));
});

test('profiles: LIGHTPANDA_CDP_ENDPOINT overrides config', () => {
  const old = process.env.LIGHTPANDA_CDP_ENDPOINT;
  process.env.LIGHTPANDA_CDP_ENDPOINT = 'ws://127.0.0.1:9444';
  try {
    eq(profiles.resolveEndpoint({ config: { browser: { cdpEndpoint: 'ws://ignored:9222' } } }), 'ws://127.0.0.1:9444');
  } finally {
    if (old == null) delete process.env.LIGHTPANDA_CDP_ENDPOINT;
    else process.env.LIGHTPANDA_CDP_ENDPOINT = old;
  }
});

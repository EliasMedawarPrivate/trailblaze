'use strict';

const path = require('path');
const fsu = require('../util/fs');

// Launches an isolated, persistent Playwright browser context for a profile.
// Each profile gets its own userDataDir -> separate cookies, localStorage,
// sessions, auth and browser data. Multiple profiles can be launched at once
// for multi-user workflows.
//
// Playwright is required lazily so the deterministic core + dry-run work without
// it installed (Node 16 friendly). Real launches require Node 18+ and
// `npx playwright install`.
async function launch(ctx, profileName, { headless = true, trace = true, video = false } = {}) {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch (e) {
    throw new Error(
      'Playwright is not installed. Run `npm install` and `npx playwright install chromium`. ' +
        '(Discovery/replay against a real browser require Node 18+.)'
    );
  }

  const profile = (ctx.profiles && ctx.profiles[profileName]) || {};
  const storageDir = path.join(ctx.root, profile.storageDir || `artifacts/profiles/${profileName}`);
  fsu.ensureDir(storageDir);

  const context = await chromium.launchPersistentContext(storageDir, {
    headless,
    viewport: profile.viewport || { width: 1440, height: 900 },
    recordVideo: video ? { dir: path.join(ctx.dir('artifacts'), 'videos') } : undefined,
  });

  if (trace) {
    await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
  }

  const page = context.pages()[0] || (await context.newPage());

  return {
    profileName,
    context,
    page,
    async stopTrace(file) {
      if (!trace) return null;
      fsu.ensureDir(path.dirname(file));
      await context.tracing.stop({ path: file });
      return file;
    },
    async close() {
      await context.close();
    },
  };
}

module.exports = { launch };

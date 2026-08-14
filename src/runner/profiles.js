'use strict';

const path = require('path');
const fsu = require('../util/fs');

// Connects Playwright's CDP client to the local Lightpanda Docker service. It
// never launches Chrome/Chromium. Each profile uses a separate BrowserContext
// and persists its storage state between runs.
async function launch(ctx, profileName, { trace = false, video = false, chromium: injectedChromium } = {}) {
  let chromium;
  if (injectedChromium) {
    chromium = injectedChromium;
  } else {
    try {
      ({ chromium } = require('@playwright/test'));
    } catch (e) {
      throw new Error('Playwright is not installed. Run `npm install`. No Chrome browser installation is required.');
    }
  }

  const profile = (ctx.profiles && ctx.profiles[profileName]) || {};
  const storageDir = path.join(ctx.root, profile.storageDir || `artifacts/profiles/${profileName}`);
  const storageStateFile = path.join(storageDir, 'storage-state.json');
  fsu.ensureDir(storageDir);

  if (video) {
    throw new Error('Lightpanda does not support video capture. Set artifacts.video to false.');
  }
  if (trace) {
    throw new Error('Lightpanda does not support Playwright tracing. Set artifacts.trace to false.');
  }

  const cdpEndpoint = resolveEndpoint(ctx);
  let browser;
  try {
    browser = await chromium.connectOverCDP({
      endpointURL: cdpEndpoint,
      timeout: (ctx.config.timeouts && ctx.config.timeouts.navigation) || 30000,
    });
  } catch (e) {
    throw new Error(
      `Cannot connect to local Lightpanda Docker at ${cdpEndpoint}. ` +
        `Start the container and expose its CDP port, then verify /json/version. ${e.message}`
    );
  }

  const contextOptions = { viewport: profile.viewport || { width: 1440, height: 900 } };
  if (fsu.exists(storageStateFile)) contextOptions.storageState = storageStateFile;
  const context = await browser.newContext(contextOptions);

  const page = await context.newPage();

  return {
    profileName,
    browser: 'lightpanda',
    cdpEndpoint,
    context,
    page,
    async stopTrace() {
      // Lightpanda does not implement Chrome's graphical tracing pipeline.
      return null;
    },
    async close() {
      try {
        await context.storageState({ path: storageStateFile });
      } catch (_) {
        // Storage persistence is best-effort because CDP support can vary by
        // Lightpanda version. Context isolation still applies for this run.
      }
      try {
        await context.close();
      } finally {
        await browser.close();
      }
    },
  };
}

function resolveEndpoint(ctx) {
  return process.env.LIGHTPANDA_CDP_ENDPOINT ||
    (ctx.config.browser && ctx.config.browser.cdpEndpoint) ||
    'ws://127.0.0.1:9222';
}

module.exports = { launch, resolveEndpoint };

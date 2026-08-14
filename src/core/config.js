'use strict';

const path = require('path');
const fsu = require('../util/fs');

const DEFAULTS = {
  // Lightpanda runs inside Docker, so a host-side app is reached through
  // host.docker.internal rather than the container's own localhost.
  baseURL: 'http://host.docker.internal:3000',
  environment: 'local',
  locale: 'en',
  defaultProfile: 'admin',
  browser: {
    provider: 'lightpanda',
    cdpEndpoint: 'ws://127.0.0.1:9222',
  },
  timeouts: { action: 15000, navigation: 30000 },
  // Lightpanda has no graphical renderer. DOM/log artifacts remain available,
  // while screenshots, video, and Playwright traces are disabled.
  artifacts: { screenshots: false, video: false, trace: false },
  dirs: {
    specs: 'specs',
    reusable: 'reusable',
    instructions: 'generated/instructions',
    playwright: 'generated/playwright',
    healed: 'healed',
    reports: 'reports',
    board: 'board',
    artifacts: 'artifacts',
    data: 'data',
    config: 'config',
  },
};

// Find the /ai-tests root by walking up from `start`.
function findRoot(start = process.cwd()) {
  let dir = path.resolve(start);
  // If we're already inside an ai-tests dir, use it.
  if (path.basename(dir) === 'ai-tests' && fsu.exists(dir)) return dir;
  for (;;) {
    const candidate = path.join(dir, 'ai-tests');
    if (fsu.exists(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function deepMerge(base, override) {
  if (override == null) return base;
  const out = Array.isArray(base) ? base.slice() : { ...base };
  for (const [k, v] of Object.entries(override)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = deepMerge(base[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

// Load all configuration for an ai-tests root.
function load(root) {
  if (!root) throw new Error('ai-tests root not found. Run `trailblaze init` first.');
  const cfgDir = path.join(root, 'config');
  const config = deepMerge(DEFAULTS, fsu.readYAML(path.join(cfgDir, 'ai-tests.config.yaml'), {}) || {});
  const profilesDoc = fsu.readYAML(path.join(cfgDir, 'profiles.yaml'), { profiles: {} }) || { profiles: {} };
  const translations = fsu.readYAML(path.join(cfgDir, 'translations.yaml'), {}) || {};
  const testData = fsu.readYAML(path.join(root, config.dirs.data, 'test-data.yaml'), {}) || {};

  return {
    root,
    config,
    profiles: profilesDoc.profiles || {},
    translations,
    statics: testData.static || {},
    dir(name) {
      return path.join(root, config.dirs[name] || name);
    },
    file(name, file) {
      return path.join(root, config.dirs[name] || name, file);
    },
  };
}

module.exports = { DEFAULTS, findRoot, load, deepMerge };

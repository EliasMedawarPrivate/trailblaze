#!/usr/bin/env node
'use strict';

// Zero-dependency test runner (Node 16+ compatible). Discovers *.test.js files
// in this directory, runs the registered tests, and reports pass/fail.

// Quiet Trailblaze's own logging during tests unless the user overrides it.
if (!process.env.TRAILBLAZE_LOG) process.env.TRAILBLAZE_LOG = 'silent';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const registry = [];
global.test = (name, fn) => registry.push({ name, fn });
global.assert = assert;
global.eq = (a, b, msg) => assert.deepStrictEqual(a, b, msg);
global.ok = (v, msg) => assert.ok(v, msg);
global.throws = (fn, msg) => assert.throws(fn, msg);

const dir = __dirname;
const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.test.js'))
  .sort();

for (const f of files) require(path.join(dir, f));

(async () => {
  let pass = 0;
  let fail = 0;
  const failures = [];
  for (const t of registry) {
    try {
      await t.fn();
      pass++;
      process.stdout.write(`\x1b[32m✓\x1b[0m ${t.name}\n`);
    } catch (e) {
      fail++;
      failures.push({ name: t.name, err: e });
      process.stdout.write(`\x1b[31m✗\x1b[0m ${t.name}\n`);
    }
  }
  process.stdout.write(`\n${pass} passed, ${fail} failed, ${registry.length} total\n`);
  if (fail) {
    process.stdout.write('\nFailures:\n');
    for (const { name, err } of failures) {
      process.stdout.write(`\n• ${name}\n  ${err.stack || err.message}\n`);
    }
    process.exit(1);
  }
})();

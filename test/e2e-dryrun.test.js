'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const fsu = require('../src/util/fs');
const configMod = require('../src/core/config');
const replay = require('../src/runner/replay');
const report = require('../src/report/report');
const board = require('../src/report/board');

// Copy the example project into a throwaway dir so tests never mutate the
// committed sample.
function freshProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trailblaze-'));
  fs.cpSync(path.join(__dirname, '..', 'examples'), dir, { recursive: true });
  // start from a clean board/reports state
  fsu.writeJSON(path.join(dir, 'ai-tests', 'board', 'board-data.json'), { updatedAt: null, tests: [] });
  return dir;
}

test('e2e: dry-run replay resolves deps + vars + translations and passes', async () => {
  const proj = freshProject();
  const ctx = configMod.load(configMod.findRoot(proj));
  const result = await replay.runTest(ctx, 'create_customer', { dryRun: true, runId: 'RUN1', seed: 7 });

  eq(result.status, 'passed');
  eq(result.dependencies, ['login']);
  // login (4 steps) ran before create_customer (4 steps)
  const groups = result.steps.map((s) => s.group);
  ok(groups.filter((g) => g === 'dependency:login').length === 4);
  ok(groups.filter((g) => g === 'main').length === 4);
  ok(result.steps.every((s) => s.status === 'passed'));
  // the {{companyName}} assertion resolved to a concrete value and passed
  eq(result.assertions.length, 1);
  eq(result.assertions[0].status, 'passed');
  ok(/Acme|Globex|Wayne|Stark|[A-Z]/.test(result.assertions[0].label));
});

test('e2e: report + board files are written with expected content', async () => {
  const proj = freshProject();
  const ctx = configMod.load(configMod.findRoot(proj));
  const result = await replay.runTest(ctx, 'create_customer', { dryRun: true, runId: 'RUN2', seed: 7 });
  report.writeReport(ctx, result);
  board.update(ctx, result);

  const reports = path.join(proj, 'ai-tests', 'reports');
  ok(fsu.exists(path.join(reports, 'runs', 'RUN2.html')), 'run report exists');
  ok(fsu.exists(path.join(reports, 'latest.html')), 'latest.html exists');
  ok(fsu.exists(path.join(reports, 'index.html')), 'index.html exists');
  const runHtml = fsu.readText(path.join(reports, 'runs', 'RUN2.html'));
  ok(runHtml.includes('Create Customer'));
  ok(runHtml.includes('passed'));

  const boardData = fsu.readJSON(path.join(proj, 'ai-tests', 'board', 'board-data.json'));
  eq(boardData.tests.length, 1);
  eq(boardData.tests[0].id, 'create_customer');
  eq(boardData.tests[0].status, 'passed');
  eq(boardData.tests[0].dependencies, ['login']);
  ok(fsu.exists(path.join(proj, 'ai-tests', 'board', 'index.html')));
});

test('e2e: a simulated selector failure is captured and marks the test failed', async () => {
  const proj = freshProject();
  const ctx = configMod.load(configMod.findRoot(proj));
  const result = await replay.runTest(ctx, 'create_customer', {
    dryRun: true,
    runId: 'RUN3',
    seed: 7,
    simulateFail: { label: 'testId=save' },
  });
  eq(result.status, 'failed');
  ok(result.failure);
  eq(result.failure.stepId, 'save');
  ok(result.steps.find((s) => s.id === 'save').status === 'failed');
});

test('e2e: runtime values are persisted for later tests', async () => {
  const proj = freshProject();
  const ctx = configMod.load(configMod.findRoot(proj));
  await replay.runTest(ctx, 'create_customer', { dryRun: true, runId: 'RUN4', seed: 7 });
  const rv = fsu.readJSON(path.join(proj, 'ai-tests', 'data', 'runtime-values.json'));
  ok(rv.create_customer);
  ok(rv.create_customer.steps.save.customerId);
});

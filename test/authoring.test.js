'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const fsu = require('../src/util/fs');
const scaffold = require('../src/core/scaffold');
const configMod = require('../src/core/config');
const authoring = require('../src/runner/authoring');
const replay = require('../src/runner/replay');
const heal = require('../src/runner/heal');

function freshProject() {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'trailblaze-auth-'));
  scaffold.init(proj);
  // a tiny spec to start from
  fsu.writeText(
    path.join(proj, 'ai-tests', 'specs', 'demo.yaml'),
    'id: demo\nname: Demo\nprofile: admin\ndata:\n  who: "{{random.firstName}}"\nsteps:\n  - Open home\nexpected:\n  - The greeting shows\n'
  );
  return configMod.load(configMod.findRoot(proj));
}

test('authoring: start + record + expect build a replayable instruction file (Claude-driven, no AI)', async () => {
  const ctx = freshProject();
  authoring.startInstruction(ctx, 'demo');
  authoring.recordStep(ctx, 'demo', { stepId: 'open', action: { goto: '/' } });
  authoring.recordStep(ctx, 'demo', { stepId: 'greet', action: { fill: { testId: 'name', value: '{{who}}' } }, screenshot: 'after' });
  authoring.recordExpect(ctx, 'demo', { visible: { testId: 'greeting' } });
  authoring.writePlaywright(ctx, 'demo');

  // the instruction file is valid and replays deterministically (dry-run)
  const result = await replay.runTest(ctx, 'demo', { dryRun: true, runId: 'A1', seed: 3 });
  eq(result.status, 'passed');
  eq(result.steps.map((s) => s.id), ['open', 'greet']);
  // generated playwright exists
  ok(fsu.exists(ctx.file('playwright', 'demo.spec.ts')));
});

test('authoring: record rejects an action with no known verb', () => {
  const ctx = freshProject();
  authoring.startInstruction(ctx, 'demo');
  throws(() => authoring.recordStep(ctx, 'demo', { action: { bogus: {} } }));
});

test('authoring: start refuses to clobber without --force', () => {
  const ctx = freshProject();
  authoring.startInstruction(ctx, 'demo');
  throws(() => authoring.startInstruction(ctx, 'demo'), /already exists/);
  authoring.startInstruction(ctx, 'demo', { force: true }); // ok
});

test('heal: applies a UI repair, validates by replay, versions it, and never touches expected', async () => {
  const ctx = freshProject();
  authoring.startInstruction(ctx, 'demo');
  authoring.recordStep(ctx, 'demo', { stepId: 'open', action: { goto: '/' } });
  authoring.recordStep(ctx, 'demo', { stepId: 'save', action: { click: { testId: 'save' } } });
  authoring.recordExpect(ctx, 'demo', { visible: { testId: 'greeting' } });

  const outcome = await heal.heal(
    ctx,
    'demo',
    { stepId: 'save', action: { click: { testId: 'save-customer' } }, cause: 'selector-change', confidence: 0.9, note: 'renamed' },
    { dryRun: true, runId: 'H1', seed: 3 }
  );
  ok(outcome.healed);
  eq(outcome.version, 2);
  ok(fsu.exists(ctx.file('healed', 'demo.v2.healed.yaml')));
  // healed doc keeps assertions verbatim and repaired the action
  const healed = fsu.readYAML(outcome.file);
  eq(healed.expected, [{ visible: { testId: 'greeting' } }]);
  eq(healed.steps.find((s) => s.id === 'save').action, { click: { testId: 'save-customer' } });
  eq(healed.healing.validated, true);
  eq(healed.healing.healedBy, 'claude-code');
  // subsequent replay now loads the healed version automatically
  const r = await replay.runTest(ctx, 'demo', { dryRun: true, runId: 'H2', seed: 3 });
  eq(r.version, 2);
});

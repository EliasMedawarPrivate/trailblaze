'use strict';

const path = require('path');
const log = require('../util/log');
const fsu = require('../util/fs');
const specMod = require('../core/spec');
const resolver = require('../core/resolver');
const versioning = require('../core/versioning');
const { VariableScope } = require('../core/variables');
const codegen = require('./codegen');
const replay = require('./replay');
const ai = require('../ai/client');
const prompts = require('../ai/prompts');

// Discovery mode: the AI drives a real browser to accomplish the spec's
// natural-language steps, recording each successful action as a deterministic
// instruction. On success it emits generated/instructions/<id>.yaml and
// generated/playwright/<id>.spec.ts.
//
// Requires Node 18+, Playwright, and ANTHROPIC_API_KEY.
async function discover(ctx, id, opts = {}) {
  ai.assertAvailable();
  const profiles = require('./profiles');

  const spec = specMod.loadById(ctx, id, { reusable: opts.reusable, mode: 'spec' });
  const cfg = ctx.config;
  const profileName = opts.profile || spec.profile || cfg.defaultProfile;
  const translator = replay.buildTranslator(ctx);
  const seed = opts.seed != null ? opts.seed : replay.hashSeed(id);
  const scope = new VariableScope({ seed, statics: ctx.statics });
  scope.setData(spec.data);

  log.title(`Discovery: ${spec.name} (profile: ${profileName})`);
  const session = await profiles.launch(ctx, profileName, {
    headless: opts.headless !== false,
    trace: cfg.artifacts.trace,
    video: cfg.artifacts.video,
  });
  const page = session.page;

  const recorded = []; // deterministic steps
  const goal = describeGoal(spec);
  const history = [];

  try {
    // Run already-discovered dependencies deterministically first (best effort).
    const loader = resolver.makeLoader(ctx);
    const chain = resolver.resolveChain(id, (rid) => (rid === id ? spec : loader(rid)));
    for (const depId of chain) {
      const dep = specMod.loadInstructions(ctx, depId);
      if (dep) log.info(`(dependency ${depId} already discovered; will be replayed in generated test)`);
      else log.warn(`dependency ${depId} has no instructions yet; discover it first for a complete test`);
    }

    for (let i = 0; i < spec.steps.length; i++) {
      const step = spec.steps[i];
      const stepText = step.text || step.id;
      const snapshot = await snapshotInteractive(page);
      const decision = await ai.askJSON({
        model: cfg.ai.model,
        maxTokens: cfg.ai.maxTokens,
        system: prompts.discoverSystem(),
        prompt: prompts.nextActionPrompt({ goal, stepText, url: page.url(), snapshot, history }),
      });
      if (!decision.action) throw new Error(`AI returned no action for step "${stepText}"`);

      const stepId = step.id && !step.freeText ? step.id : slug(stepText, i);
      const det = { id: stepId, action: decision.action };
      if (decision.screenshot) det.screenshot = decision.screenshot;

      // execute the recorded action deterministically to confirm it works
      await executeOnce(page, det, scope, translator, cfg);
      recorded.push(det);
      history.push({ step: stepText, action: decision.action });
      log.ok(`recorded: ${stepId} -> ${JSON.stringify(decision.action)}`);
      if (decision.done) break;
    }
  } finally {
    try {
      await session.stopTrace(path.join(ctx.dir('artifacts'), 'traces', `discover-${id}.zip`));
    } catch (_) {}
    await session.close();
  }

  // Build the deterministic instruction document.
  const instrDoc = {
    id: spec.id,
    name: spec.name,
    profile: profileName,
    requires: spec.requires,
    data: spec.data,
    meta: {
      discoveredAt: new Date().toISOString(),
      discoveredBy: cfg.ai.model,
      baseURL: cfg.baseURL,
    },
    steps: recorded,
    expected: spec.expected,
  };

  const instrFile = ctx.file('instructions', `${id}.yaml`);
  fsu.writeYAML(instrFile, instrDoc);
  log.ok(`wrote ${path.relative(ctx.root, instrFile)}`);

  // Generate the runnable Playwright test.
  writePlaywright(ctx, instrDoc, id);

  // Validate by replaying deterministically (no AI).
  const result = await replay.runTest(ctx, id, { profile: profileName, headless: opts.headless !== false });
  result.mode = 'discover';
  return { instrDoc, result };
}

function writePlaywright(ctx, instrDoc, id) {
  const translator = replay.buildTranslator(ctx);
  const scope = new VariableScope({ seed: replay.hashSeed(id), statics: ctx.statics });
  const loader = resolver.makeLoader(ctx);
  const parsed = specMod.validate(instrDoc, { mode: 'instructions' }).spec;
  const chain = resolver.resolveChain(id, (rid) => (rid === id ? parsed : loader(rid)));
  const code = codegen.generate(ctx, parsed, { loader, translator, variables: scope, chain });
  const file = ctx.file('playwright', `${id}.spec.ts`);
  fsu.writeText(file, code);
  log.ok(`wrote ${path.relative(ctx.root, file)}`);
  return file;
}

async function executeOnce(page, det, scope, translator, cfg) {
  const engineMod = require('./engine');
  const engine = engineMod.createPlaywrightEngine(page, { baseURL: cfg.baseURL, timeout: cfg.timeouts.action });
  const verb = Object.keys(det.action)[0];
  const arg = det.action[verb];
  const selectors = require('../core/selectors');
  const opts = { translator, variables: scope };
  if (verb === 'goto') return engine.navigate('goto', scope.resolve(arg));
  if (['reload', 'back', 'forward'].includes(verb)) return engine.navigate(verb);
  if (verb === 'waitForURL') return engine.wait('waitForURL', scope.resolve(arg));
  if (verb === 'waitForTimeout') return engine.wait('waitForTimeout', arg);
  const desc = selectors.describe(arg, opts);
  if (verb === 'waitFor') return engine.wait('waitFor', desc, { state: arg.state || 'visible' });
  if (['fill', 'type'].includes(verb)) return engine.interact(verb, desc, scope.resolve(arg.value), { delay: arg.delay });
  if (verb === 'press') return engine.interact('press', desc, null, { key: arg.key });
  if (verb === 'select') return engine.interact('select', desc, scope.resolve(arg.value), { label: arg.label });
  if (verb === 'upload') return engine.interact('upload', desc, null, { files: arg.files });
  return engine.interact(verb, desc);
}

// Capture interactive elements as a compact snapshot for the AI.
async function snapshotInteractive(page) {
  try {
    return await page.evaluate(() => {
      const els = Array.from(
        document.querySelectorAll('a,button,input,select,textarea,[role],[data-testid],[onclick]')
      ).slice(0, 120);
      return els
        .map((el) => {
          const attrs = [];
          if (el.getAttribute('data-testid')) attrs.push(`testid=${el.getAttribute('data-testid')}`);
          if (el.getAttribute('role')) attrs.push(`role=${el.getAttribute('role')}`);
          if (el.id) attrs.push(`#${el.id}`);
          if (el.name) attrs.push(`name=${el.name}`);
          if (el.placeholder) attrs.push(`placeholder=${el.placeholder}`);
          const text = (el.innerText || el.value || '').trim().slice(0, 40);
          return `<${el.tagName.toLowerCase()} ${attrs.join(' ')}>${text}`;
        })
        .join('\n');
    });
  } catch {
    return '(snapshot unavailable)';
  }
}

function describeGoal(spec) {
  const steps = spec.steps.map((s) => s.text || s.id).join('; ');
  return `${spec.name}. Steps: ${steps}. Expected: ${(spec.expected || []).map((e) => JSON.stringify(e)).join('; ')}`;
}
function slug(text, i) {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 24) || `step_${i + 1}`
  );
}

module.exports = { discover, writePlaywright };

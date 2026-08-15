'use strict';

const path = require('path');
const fsu = require('../util/fs');
const log = require('../util/log');
const specMod = require('../core/spec');
const resolver = require('../core/resolver');
const selectors = require('../core/selectors');
const { VariableScope } = require('../core/variables');
const { Translator } = require('../core/translations');
const versioning = require('../core/versioning');
const artifacts = require('./artifacts');
const engineMod = require('./engine');

// Run a test deterministically (no AI). Returns a structured run result.
//
// opts:
//   dryRun: boolean        -> use the simulator (no browser, no files)
//   runId: string          -> deterministic run id (default from clock)
//   clock: () => number    -> injectable time source (default Date.now)
//   seed: number           -> RNG seed for {{random.*}} (default derived from runId)
//   simulateFail: {label}  -> dry-run only: throw when a selector label matches
//   captureValues: {}      -> dry-run only: values returned by capture()
//   trace, video          -> real-run options (unsupported by Lightpanda)
async function runTest(ctx, id, opts = {}) {
  const clock = opts.clock || Date.now;
  const startedMs = clock();
  const runId = opts.runId || slugTime(startedMs);
  const seed = opts.seed != null ? opts.seed : hashSeed(runId + ':' + id);

  let instr;
  if (opts.instrDoc) {
    const { spec, errors } = specMod.validate(opts.instrDoc, { mode: 'instructions', source: `${id} (candidate)` });
    if (errors.length) throw new Error(`Invalid candidate instructions:\n  - ${errors.join('\n  - ')}`);
    instr = spec;
  } else {
    instr = specMod.loadInstructions(ctx, id);
  }
  if (!instr) {
    const err = new Error(`no deterministic instructions for "${id}". Run discovery first.`);
    err.code = 'NO_INSTRUCTIONS';
    throw err;
  }

  const cfg = ctx.config;
  const profileName = opts.profile || instr.profile || cfg.defaultProfile;
  const translator = buildTranslator(ctx);
  const scope = new VariableScope({ seed, statics: ctx.statics });

  // dependency chain (reusable workflows run first)
  const loader = resolver.makeLoader(ctx);
  const chain = resolver.resolveChain(id, (rid) => {
    if (rid === id) return instr;
    return loader(rid);
  });

  const result = newResult(ctx, { id, instr, profileName, runId, startedMs, mode: opts.dryRun ? 'dry-run' : 'replay' });
  result.dependencies = chain.slice();
  result.reused = chain.slice();

  // build the engine
  let session = null;
  let engine;
  if (opts.dryRun) {
    engine = engineMod.createDryEngine({
      baseURL: cfg.baseURL,
      failAt: opts.simulateFail || null,
      captureValues: opts.captureValues || {},
    });
  } else {
    if (cfg.artifacts.screenshots) {
      throw new Error('Lightpanda does not support real screenshots. Set artifacts.screenshots to false.');
    }
    const profiles = require('./profiles');
    session = await profiles.launch(ctx, profileName, {
      trace: cfg.artifacts.trace,
      video: cfg.artifacts.video,
    });
    engine = engineMod.createPlaywrightEngine(session.page, {
      baseURL: cfg.baseURL,
      timeout: cfg.timeouts.action,
      screenshots: false,
    });
  }

  try {
    // run dependencies, then the test itself
    for (const depId of chain) {
      const dep = depId === id ? instr : loader(depId);
      const ok = await runSteps(ctx, dep, engine, scope, translator, result, runId, `dependency:${depId}`, opts);
      if (!ok) break;
    }
    if (result.status !== 'failed') {
      const ok = await runSteps(ctx, instr, engine, scope, translator, result, runId, 'main', opts);
      if (ok) await runAssertions(ctx, instr.expected, engine, scope, translator, result, 'main');
    }
  } catch (e) {
    result.status = 'failed';
    if (!result.failure) result.failure = { message: e.message };
  } finally {
    if (session) {
      try {
        result.artifacts.trace = await session.stopTrace(artifacts.runPaths(ctx, runId).traceFile);
      } catch (_) {}
      await session.close();
    }
  }

  // finalize
  if (result.status !== 'failed') result.status = 'passed';
  result.durationMs = clock() - startedMs;
  result.logs = await safeLogs(engine);
  if (!opts.dryRun) {
    result.artifacts.logFile = artifacts.writeLog(ctx, runId, result.logs);
  }
  persistRuntimeValues(ctx, id, scope);
  return result;
}

async function runSteps(ctx, instr, engine, scope, translator, result, runId, group, opts) {
  scope.setData(instr.data);
  for (const step of instr.steps) {
    const rec = { group, id: step.id, label: '', status: 'passed', durationMs: 0, screenshots: [], error: null };
    const t0 = (opts.clock || Date.now)();
    try {
      if (!step.action) throw new Error(`step "${step.id}" has no action`);
      const verb = Object.keys(step.action)[0];
      const arg = step.action[verb];
      rec.verb = verb;

      if (step.screenshot === 'before' || step.screenshot === 'both') {
        await capture(ctx, engine, runId, instr.id, step.id, 'before', rec);
      }

      rec.label = await execAction(engine, verb, arg, scope, translator);

      // inline step assertions
      if (step.expect && step.expect.length) {
        await runAssertions(ctx, step.expect, engine, scope, translator, result, group, step.id);
      }

      // captures
      if (step.capture) {
        for (const [name, source] of Object.entries(step.capture)) {
          const val = await engine.capture(name, source);
          scope.capture(step.id, name, val);
        }
      }

      if (step.screenshot === 'after' || step.screenshot === 'both' || (typeof step.screenshot === 'string' && !['before', 'after', 'both'].includes(step.screenshot))) {
        const when = typeof step.screenshot === 'string' && !['before', 'after', 'both'].includes(step.screenshot) ? step.screenshot : 'after';
        await capture(ctx, engine, runId, instr.id, step.id, when, rec);
      }
      log.step(`${group === 'main' ? '' : group + ' '}${step.id}: ${rec.label}`);
    } catch (e) {
      rec.status = step.optional ? 'skipped' : 'failed';
      rec.error = e.message;
      rec.durationMs = (opts.clock || Date.now)() - t0;
      result.steps.push(rec);
      if (!step.optional) {
        result.status = 'failed';
        result.failure = await buildFailure(ctx, engine, runId, instr.id, step, rec);
        log.error(`${step.id} failed: ${e.message}`);
        return false;
      }
      log.warn(`${step.id} skipped (optional): ${e.message}`);
      continue;
    }
    rec.durationMs = (opts.clock || Date.now)() - t0;
    result.steps.push(rec);
  }
  return true;
}

async function execAction(engine, verb, arg, scope, translator) {
  const opts = { translator, variables: scope };
  switch (verb) {
    case 'goto':
      await engine.navigate('goto', scope.resolve(arg));
      return `goto ${scope.resolve(arg)}`;
    case 'reload':
    case 'back':
    case 'forward':
      await engine.navigate(verb);
      return verb;
    case 'waitForURL':
      await engine.wait('waitForURL', scope.resolve(arg));
      return `waitForURL ${scope.resolve(arg)}`;
    case 'waitForTimeout':
      await engine.wait('waitForTimeout', arg);
      return `waitForTimeout ${arg}`;
    case 'waitFor': {
      const desc = selectors.describe(arg, opts);
      await engine.wait('waitFor', desc, { state: arg.state || 'visible' });
      return `waitFor ${selectors.toLabel(desc)} (${arg.state || 'visible'})`;
    }
    case 'fill':
    case 'type': {
      const desc = selectors.describe(arg, opts);
      const value = scope.resolve(arg.value);
      await engine.interact(verb, desc, value, { delay: arg.delay });
      return `${verb} ${selectors.toLabel(desc)} = "${value}"`;
    }
    case 'press': {
      const desc = selectors.describe(arg, opts);
      await engine.interact('press', desc, null, { key: arg.key });
      return `press ${selectors.toLabel(desc)} <${arg.key}>`;
    }
    case 'select': {
      const desc = selectors.describe(arg, opts);
      await engine.interact('select', desc, scope.resolve(arg.value), { label: arg.label });
      return `select ${selectors.toLabel(desc)} = ${arg.label || scope.resolve(arg.value)}`;
    }
    case 'upload': {
      const files = scope.resolve(arg.files);
      // `trigger:` is for controls with no persistent <input type=file> for
      // Playwright to target — clicking it opens a native file chooser instead
      // (see engine.js). `selector:`/`role:`/etc. directly on the action keeps
      // the original direct-input-element path.
      if (arg.trigger) {
        const triggerDesc = selectors.describe(arg.trigger, opts);
        await engine.interact('upload', triggerDesc, null, { files, viaChooser: true });
        return `upload (file chooser) ${selectors.toLabel(triggerDesc)}`;
      }
      const desc = selectors.describe(arg, opts);
      await engine.interact('upload', desc, null, { files });
      return `upload ${selectors.toLabel(desc)}`;
    }
    case 'click':
    case 'dblclick':
    case 'hover':
    case 'check':
    case 'uncheck':
    case 'focus':
    case 'scrollIntoView': {
      const desc = selectors.describe(arg, opts);
      await engine.interact(verb, desc);
      return `${verb} ${selectors.toLabel(desc)}`;
    }
    default:
      throw new Error(`unsupported action verb: ${verb}`);
  }
}

async function runAssertions(ctx, list, engine, scope, translator, result, group, stepId) {
  for (const a of list || []) {
    const type = Object.keys(a).find((k) => specMod.ASSERT_KEYS.includes(k));
    if (!type) continue;
    const body = scope.resolve(a[type]);
    let desc = null;
    if (type !== 'url') {
      try {
        desc = selectors.describe(body, { translator, variables: scope });
      } catch (e) {
        result.assertions.push({ group, stepId, type, status: 'failed', error: e.message });
        result.status = 'failed';
        if (!result.failure) result.failure = { message: e.message, stepId };
        return;
      }
    }
    const res = await engine.assert(type, body, desc);
    const arec = { group, stepId, type, label: assertLabel(type, body, desc), status: res.ok ? 'passed' : 'failed', error: res.error || null };
    result.assertions.push(arec);
    if (!res.ok) {
      result.status = 'failed';
      result.failure = result.failure || {
        stepId: stepId || `expect:${type}`,
        assertion: arec.label,
        message: res.error || `assertion ${type} failed`,
        url: await engine.url(),
      };
    }
  }
}

function assertLabel(type, body, desc) {
  if (type === 'url') return `url ${body.contains ? 'contains ' + body.contains : 'equals ' + body.equals}`;
  const where = desc ? selectors.toLabel(desc) : '';
  const extra = body.equals != null ? ` equals "${body.equals}"` : body.contains != null ? ` contains "${body.contains}"` : '';
  return `${type} ${where}${extra}`;
}

async function capture(ctx, engine, runId, testId, stepId, when, rec) {
  const out = await engine.screenshot(artifacts.screenshotPath(ctx, runId, testId, stepId, when));
  if (out) rec.screenshots.push(artifacts.relFromReport(ctx, out));
}

async function buildFailure(ctx, engine, runId, testId, step, rec) {
  const verb = step.action ? Object.keys(step.action)[0] : null;
  let domFile = null;
  let shot = null;
  try {
    const html = await engine.dom();
    if (html && engine.type !== 'dry') domFile = artifacts.relFromReport(ctx, artifacts.writeDom(ctx, runId, testId, step.id, html));
  } catch (_) {}
  try {
    const out = await engine.screenshot(artifacts.screenshotPath(ctx, runId, testId, step.id, 'failure'));
    if (out) {
      shot = artifacts.relFromReport(ctx, out);
      rec.screenshots.push(shot);
    }
  } catch (_) {}
  let url = '';
  try {
    url = await engine.url();
  } catch (_) {}
  return {
    stepId: step.id,
    verb,
    expected: rec.label || (verb ? verb : 'action'),
    selector: step.action && verb ? JSON.stringify(step.action[verb]) : null,
    message: rec.error,
    url,
    screenshot: shot,
    dom: domFile,
  };
}

function newResult(ctx, { id, instr, profileName, runId, startedMs, mode }) {
  return {
    id,
    name: instr.name,
    profile: profileName,
    environment: ctx.config.environment,
    baseURL: ctx.config.baseURL,
    locale: ctx.config.locale,
    mode,
    runId,
    startedAt: new Date(startedMs).toISOString(),
    durationMs: 0,
    status: 'passed',
    source: instr._source ? path.relative(ctx.root, instr._source) : null,
    version: versioning.latestVersionNumber(ctx, id),
    dependencies: [],
    reused: [],
    steps: [],
    assertions: [],
    artifacts: { trace: null, video: null, logFile: null },
    logs: [],
    failure: null,
    healing: null,
  };
}

function buildTranslator(ctx) {
  const tcfg = ctx.translations || {};
  const t = new Translator({
    locale: tcfg.locale || ctx.config.locale,
    fallbackLocale: tcfg.fallbackLocale || 'en',
    onMissingKey: tcfg.onMissingKey || 'warn',
  });
  // translation files are resolved relative to the project root (parent of ai-tests)
  const projectRoot = path.dirname(ctx.root);
  t.load(tcfg.translationFiles || [], projectRoot);
  return t;
}

function persistRuntimeValues(ctx, id, scope) {
  try {
    const file = ctx.file('data', 'runtime-values.json');
    const all = fsu.readJSON(file, {});
    all[id] = scope.snapshot();
    fsu.writeJSON(file, all);
  } catch (_) {}
}

async function safeLogs(engine) {
  try {
    return await engine.logs();
  } catch {
    return [];
  }
}

function slugTime(ms) {
  return new Date(ms).toISOString().replace(/[:.]/g, '-');
}
function hashSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

module.exports = { runTest, slugTime, hashSeed, buildTranslator };

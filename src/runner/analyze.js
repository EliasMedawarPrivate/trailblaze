'use strict';

const path = require('path');
const fsu = require('../util/fs');
const log = require('../util/log');

// Collect a consolidated failure-context bundle for a failed run and write it to
// artifacts/failures/<id>.json. There is NO LLM call here — this exists so that
// Claude Code (the agent) can read the bundle (screenshot, DOM snapshot, trace,
// failed selector, URL, logs) and reason about the cause / repair itself.
async function failureContext(ctx, id, opts = {}) {
  const replay = require('./replay');
  let result = opts.result;
  if (!result) {
    result = await replay.runTest(ctx, id, {
      profile: opts.profile,
      dryRun: !!opts.dryRun,
      headless: opts.headless !== false,
    });
  }

  if (result.status !== 'failed') {
    log.ok(`${id} passed — no failure to analyze.`);
    return { status: 'passed', id };
  }

  const f = result.failure || {};
  const bundle = {
    id,
    status: 'failed',
    runId: result.runId,
    profile: result.profile,
    baseURL: result.baseURL,
    failedStep: f.stepId || null,
    verb: f.verb || null,
    failedSelector: f.selector || null,
    attemptedAction: f.expected || null,
    error: f.message || null,
    url: f.url || null,
    assertion: f.assertion || null,
    artifacts: {
      screenshot: abs(ctx, f.screenshot),
      domSnapshot: abs(ctx, f.dom),
      trace: result.artifacts.trace || null,
      log: result.artifacts.logFile || null,
    },
    recentLogs: (result.logs || []).slice(-30),
    report: path.join(ctx.dir('reports'), 'runs', `${result.runId}.html`),
    // guidance the agent should follow when deciding what to do next
    instructions:
      'Read domSnapshot + screenshot. Decide if this is a UI/selector/timing issue ' +
      '(repairable via `trailblaze heal`) or a real application bug / business-logic ' +
      'change (do NOT auto-heal; recommend human review). Never change assertions.',
  };

  const out = ctx.file('artifacts', path.join('failures', `${id}.json`));
  fsu.writeJSON(out, bundle);
  log.title(`Failure context for ${id}`);
  log.info(`failed step: ${bundle.failedStep} (${bundle.verb || ''})`);
  log.info(`selector:    ${bundle.failedSelector || '—'}`);
  log.info(`error:       ${bundle.error || '—'}`);
  log.info(`url:         ${bundle.url || '—'}`);
  if (bundle.artifacts.domSnapshot) log.info(`dom:         ${bundle.artifacts.domSnapshot}`);
  if (bundle.artifacts.screenshot) log.info(`screenshot:  ${bundle.artifacts.screenshot}`);
  log.info(`bundle:      ${path.relative(ctx.root, out)}`);
  return bundle;
}

// failure paths are stored relative to reports/runs/ for HTML linking; resolve
// them to absolute paths for the bundle the agent reads.
function abs(ctx, relFromReport) {
  if (!relFromReport) return null;
  if (path.isAbsolute(relFromReport)) return relFromReport;
  return path.resolve(path.join(ctx.dir('reports'), 'runs'), relFromReport);
}

module.exports = { failureContext };

'use strict';

const fsu = require('../util/fs');
const log = require('../util/log');
const ai = require('../ai/client');
const prompts = require('../ai/prompts');

// Analyze a failure with AI (read-only — never modifies files).
// Reproduces the failure via a replay run (unless a prior result is supplied),
// then asks the model to classify and explain the cause.
async function analyze(ctx, id, opts = {}) {
  ai.assertAvailable();
  const replay = require('./replay');

  let result = opts.result;
  if (!result) {
    result = await replay.runTest(ctx, id, { profile: opts.profile, headless: opts.headless !== false });
  }
  if (result.status !== 'failed') {
    log.ok(`${id} passed — nothing to analyze.`);
    return { status: 'passed', explanation: 'Test passed; no failure to analyze.' };
  }

  const failure = result.failure || {};
  const dom = failure.dom ? safeRead(absFromReport(ctx, failure.dom)) : '';
  const explanation = await ai.askJSON({
    model: ctx.config.ai.model,
    maxTokens: ctx.config.ai.maxTokens,
    system: prompts.analyzeSystem(),
    prompt: prompts.analyzePrompt({ failure, step: { id: failure.stepId, verb: failure.verb }, dom, logs: result.logs }),
  });

  log.title(`Analysis for ${id}`);
  log.info(`cause: ${explanation.cause} (confidence ${explanation.confidence})`);
  log.info(explanation.explanation);
  log.info(`recommendation: ${explanation.recommendation}`);
  return { status: 'failed', explanation };
}

function absFromReport(ctx, rel) {
  const path = require('path');
  return path.resolve(path.join(ctx.dir('reports'), 'runs'), rel);
}
function safeRead(p) {
  try {
    return fsu.readText(p);
  } catch {
    return '';
  }
}

module.exports = { analyze };

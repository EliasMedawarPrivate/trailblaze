'use strict';

const path = require('path');
const fsu = require('../util/fs');
const log = require('../util/log');
const specMod = require('../core/spec');
const versioning = require('../core/versioning');
const ai = require('../ai/client');
const prompts = require('../ai/prompts');

// Auto-heal a failed deterministic test.
// 1) reproduce the failure (replay), 2) ask AI for a UI-only repair,
// 3) build a candidate (NEVER touching `expected:`), 4) validate by replaying
// the candidate, 5) on success version + persist; on failure keep old + report.
async function heal(ctx, id, opts = {}) {
  ai.assertAvailable();
  const replay = require('./replay');

  const current = specMod.loadInstructions(ctx, id);
  if (!current) throw new Error(`no instructions for "${id}" — discover it first.`);

  let result = opts.result;
  if (!result) result = await replay.runTest(ctx, id, { profile: opts.profile, headless: opts.headless !== false });
  if (result.status !== 'failed') {
    log.ok(`${id} passed — no healing needed.`);
    return { healed: false, reason: 'passed' };
  }

  const failure = result.failure || {};
  const failedStep = (current.steps || []).find((s) => s.id === failure.stepId);
  if (!failedStep) {
    return { healed: false, reason: 'failure not attributable to a known step', failure };
  }

  const dom = failure.dom ? safeRead(absFromReport(ctx, failure.dom)) : '';
  const proposal = await ai.askJSON({
    model: ctx.config.ai.model,
    maxTokens: ctx.config.ai.maxTokens,
    system: prompts.healSystem(),
    prompt: prompts.healPrompt({ failure, step: failedStep, dom, logs: result.logs }),
  });

  if (!proposal.repairable || !proposal.newAction) {
    log.warn(`not auto-repairable (cause: ${proposal.cause}). ${proposal.recommendation || ''}`);
    return { healed: false, reason: 'not-repairable', proposal };
  }

  // Build candidate doc — UI repair only. `expected:` is copied verbatim.
  const candidate = buildCandidate(current, failedStep.id, proposal);

  // Validate by replaying the candidate (no disk write yet).
  const validation = await replay.runTest(ctx, id, {
    instrDoc: candidate,
    profile: opts.profile,
    headless: opts.headless !== false,
  });

  if (validation.status !== 'passed') {
    log.error(`healing candidate failed validation — keeping old version. Human review recommended.`);
    return { healed: false, reason: 'validation-failed', proposal, validation };
  }

  // Persist a new healed version + diff.
  const changes = versioning.diffInstructions(current, candidate);
  const { file, version } = versioning.writeHealed(ctx, id, candidate, {
    healedAt: new Date().toISOString(),
    model: ctx.config.ai.model,
    confidence: proposal.confidence,
    cause: proposal.cause,
    recommendation: proposal.recommendation || 'Auto-applied UI repair; review the change.',
    changes,
    validated: true,
  });
  log.ok(`healed -> ${path.relative(ctx.root, file)} (v${version}, confidence ${proposal.confidence})`);
  return { healed: true, file, version, changes, proposal, validation };
}

// Guard: assertions are immutable. We rebuild the doc from `current`, replacing
// only the failed step's action (and optionally inserting a wait before it).
function buildCandidate(current, stepId, proposal) {
  const steps = [];
  for (const s of current.steps) {
    if (s.id === stepId) {
      if (proposal.addWaitBefore) {
        steps.push({ id: `${stepId}_wait`, action: proposal.addWaitBefore });
      }
      steps.push(Object.assign({}, s, { action: proposal.newAction }));
    } else {
      steps.push(s);
    }
  }
  return {
    id: current.id,
    name: current.name,
    profile: current.profile,
    requires: current.requires,
    data: current.data,
    meta: current.meta,
    steps,
    expected: current.expected, // verbatim — never modified by the healer
  };
}

function absFromReport(ctx, rel) {
  return path.resolve(path.join(ctx.dir('reports'), 'runs'), rel);
}
function safeRead(p) {
  try {
    return fsu.readText(p);
  } catch {
    return '';
  }
}

module.exports = { heal, buildCandidate };

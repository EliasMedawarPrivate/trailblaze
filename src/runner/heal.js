'use strict';

const path = require('path');
const log = require('../util/log');
const specMod = require('../core/spec');
const versioning = require('../core/versioning');

// Apply a Claude-authored UI repair, validate it by replay, and version it.
//
// There is NO LLM call here. Claude Code (the agent) inspects the failure context
// (see analyze.failureContext), decides the UI-only fix, and passes it in as
// `decision`. This module enforces the safety contract and the deterministic
// validate+version mechanics:
//   - only the failed step's ACTION is replaced (optionally a wait is inserted)
//   - business assertions (`expected:`) are copied verbatim and never touched
//   - the candidate is kept ONLY if it passes a replay validation
//
// decision: { stepId, action, addWaitBefore?, cause?, confidence?, note? }
async function heal(ctx, id, decision = {}, opts = {}) {
  const replay = require('./replay');
  const current = specMod.loadInstructions(ctx, id);
  if (!current) throw new Error(`no instructions for "${id}" — discover it first.`);

  const stepId = decision.stepId;
  const failedStep = (current.steps || []).find((s) => s.id === stepId);
  if (!failedStep) throw new Error(`step "${stepId}" not found in ${id} instructions.`);
  if (!decision.action || typeof decision.action !== 'object') {
    throw new Error('heal requires a repaired --action object (UI-only).');
  }

  const candidate = buildCandidate(current, stepId, decision);

  // Validate by replaying the candidate (no disk write yet).
  const validation = await replay.runTest(ctx, id, {
    instrDoc: candidate,
    profile: opts.profile,
    dryRun: !!opts.dryRun,
    headless: opts.headless !== false,
    runId: opts.runId,
    seed: opts.seed,
  });

  if (validation.status !== 'passed') {
    log.error(`healing candidate failed validation — keeping the old version. Human review recommended.`);
    return { healed: false, reason: 'validation-failed', validation };
  }

  const changes = versioning.diffInstructions(current, candidate);
  const { file, version } = versioning.writeHealed(ctx, id, candidate, {
    healedAt: new Date().toISOString(),
    healedBy: 'claude-code',
    confidence: decision.confidence != null ? decision.confidence : null,
    cause: decision.cause || 'ui-change',
    recommendation: decision.note || 'UI-only repair authored by Claude Code; validated by replay.',
    changes,
    validated: true,
  });
  log.ok(`healed -> ${path.relative(ctx.root, file)} (v${version})`);
  return { healed: true, file, version, changes, validation };
}

// Rebuild the doc, replacing ONLY the failed step's action (and optionally
// inserting a wait before it). `expected:` is copied verbatim — assertions are
// immutable to the healer.
function buildCandidate(current, stepId, decision) {
  const steps = [];
  for (const s of current.steps) {
    if (s.id === stepId) {
      if (decision.addWaitBefore) steps.push({ id: `${stepId}_wait`, action: decision.addWaitBefore });
      steps.push(Object.assign({}, s, { action: decision.action }));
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

module.exports = { heal, buildCandidate };

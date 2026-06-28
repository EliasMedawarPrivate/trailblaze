'use strict';

const path = require('path');
const log = require('../util/log');
const fsu = require('../util/fs');
const specMod = require('../core/spec');
const resolver = require('../core/resolver');
const codegen = require('./codegen');
const { VariableScope } = require('../core/variables');

// Deterministic authoring primitives used DURING discovery.
//
// Discovery itself is performed by Claude Code (the agent), using its own
// browser + reasoning tools — there is NO LLM API call in this plugin. Claude
// observes the UI, decides the next deterministic action, and calls these helpers
// to persist it. The plugin guarantees the file schema, never invents selectors.

// Initialize an empty deterministic instruction file from a spec (copying id,
// name, profile, requires, data). Overwrites only with --force.
function startInstruction(ctx, id, { profile, force = false } = {}) {
  const file = ctx.file('instructions', `${id}.yaml`);
  if (fsu.exists(file) && !force) {
    throw new Error(`${path.relative(ctx.root, file)} already exists. Use --force to recreate, or 'record' to append.`);
  }
  let spec = null;
  try {
    spec = specMod.loadById(ctx, id, { reusable: true });
  } catch {
    try {
      spec = specMod.loadById(ctx, id, { reusable: false });
    } catch {
      spec = null;
    }
  }
  const doc = {
    id,
    name: (spec && spec.name) || id,
    profile: profile || (spec && spec.profile) || ctx.config.defaultProfile,
    requires: (spec && spec.requires) || [],
    data: (spec && spec.data) || {},
    meta: {
      discoveredAt: new Date().toISOString(),
      discoveredBy: 'claude-code',
      baseURL: ctx.config.baseURL,
    },
    steps: [],
    expected: (spec && spec.expected && spec.expected.every((e) => typeof e === 'object') && spec.expected) || [],
  };
  fsu.writeYAML(file, doc);
  log.ok(`started ${path.relative(ctx.root, file)}`);
  return file;
}

function loadDoc(ctx, id) {
  const file = ctx.file('instructions', `${id}.yaml`);
  if (!fsu.exists(file)) {
    throw new Error(`no instructions for "${id}". Run 'trailblaze start ${id}' first.`);
  }
  return { file, doc: fsu.readYAML(file) };
}

// Append a recorded deterministic step. `action` is a single-verb action object.
function recordStep(ctx, id, { stepId, action, screenshot, capture, optional } = {}) {
  if (!action || typeof action !== 'object') throw new Error('record requires an --action object');
  const { file, doc } = loadDoc(ctx, id);
  doc.steps = doc.steps || [];
  const sid = stepId || `step_${doc.steps.length + 1}`;
  const step = { id: sid, action };
  if (screenshot) step.screenshot = screenshot;
  if (capture) step.capture = capture;
  if (optional) step.optional = true;

  // validate the appended step in isolation (exactly one known verb)
  const probe = specMod.validate({ id, steps: [step] }, { mode: 'instructions', source: `${id}:${sid}` });
  const stepErrors = probe.errors.filter((e) => !/missing non-empty/.test(e));
  if (stepErrors.length) throw new Error(`invalid step:\n  - ${stepErrors.join('\n  - ')}`);

  doc.steps.push(step);
  fsu.writeYAML(file, doc);
  log.ok(`recorded step "${sid}": ${JSON.stringify(action)}`);
  return sid;
}

// Append a top-level expected assertion.
function recordExpect(ctx, id, assertion) {
  if (!assertion || typeof assertion !== 'object') throw new Error('expect requires an assertion object');
  const { file, doc } = loadDoc(ctx, id);
  doc.expected = doc.expected || [];
  doc.expected.push(assertion);
  fsu.writeYAML(file, doc);
  log.ok(`recorded assertion: ${JSON.stringify(assertion)}`);
}

// (Re)generate the runnable Playwright test from the current instruction doc.
function writePlaywright(ctx, id) {
  const instr = specMod.loadInstructions(ctx, id);
  if (!instr) throw new Error(`no instructions for "${id}".`);
  const doc = fsu.readYAML(instr._source);
  const replay = require('./replay');
  const translator = replay.buildTranslator(ctx);
  const scope = new VariableScope({ seed: replay.hashSeed(id), statics: ctx.statics });
  const loader = resolver.makeLoader(ctx);
  const parsed = specMod.validate(doc, { mode: 'instructions' }).spec;
  const chain = resolver.resolveChain(id, (rid) => (rid === id ? parsed : loader(rid)));
  const code = codegen.generate(ctx, parsed, { loader, translator, variables: scope, chain });
  const out = ctx.file('playwright', `${id}.spec.ts`);
  fsu.writeText(out, code);
  log.ok(`wrote ${path.relative(ctx.root, out)}`);
  return out;
}

module.exports = { startInstruction, recordStep, recordExpect, writePlaywright };

'use strict';

const path = require('path');
const fsu = require('../util/fs');

const ACTION_KEYS = [
  'goto', 'reload', 'back', 'forward',
  'click', 'dblclick', 'fill', 'type', 'press', 'check', 'uncheck',
  'select', 'hover', 'upload', 'focus', 'scrollIntoView',
  'waitFor', 'waitForURL', 'waitForTimeout',
];

const ASSERT_KEYS = [
  'visible', 'hidden', 'text', 'value', 'count', 'url',
  'enabled', 'disabled', 'checked', 'attribute',
];

// Validate + normalize a parsed spec / instruction document.
// Returns { spec, errors: [] }. `mode` is 'spec' (free-text steps allowed) or
// 'instructions' (every step must be structured).
function validate(doc, { mode = 'spec', source = '<doc>' } = {}) {
  const errors = [];
  const at = (m) => errors.push(`${source}: ${m}`);

  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return { spec: null, errors: [`${source}: document must be a mapping`] };
  }

  if (!doc.id || typeof doc.id !== 'string') at('missing required string field "id"');
  else if (!/^[a-z0-9_]+$/.test(doc.id)) at(`id "${doc.id}" must be snake_case [a-z0-9_]`);

  const spec = {
    id: doc.id,
    name: doc.name || doc.id,
    profile: doc.profile || null,
    requires: normList(doc.requires),
    data: doc.data || {},
    steps: [],
    expected: normList(doc.expected),
    tags: normList(doc.tags),
    meta: doc.meta || {},
    healing: doc.healing || null,
  };

  if (!Array.isArray(doc.steps) || doc.steps.length === 0) {
    at('missing non-empty "steps" list');
  } else {
    doc.steps.forEach((step, i) => {
      if (typeof step === 'string') {
        if (mode === 'instructions') at(`step #${i + 1} must be structured in instructions mode`);
        spec.steps.push({ id: `step_${i + 1}`, text: step, freeText: true });
        return;
      }
      if (!step || typeof step !== 'object') {
        at(`step #${i + 1} must be a string or mapping`);
        return;
      }
      const id = step.id || `step_${i + 1}`;
      if (mode === 'instructions') {
        if (!step.action || typeof step.action !== 'object') {
          at(`step "${id}" missing an action object`);
        } else {
          const keys = Object.keys(step.action).filter((k) => ACTION_KEYS.includes(k));
          if (keys.length === 0) at(`step "${id}" action has no known verb (${ACTION_KEYS.join(', ')})`);
          if (keys.length > 1) at(`step "${id}" action must have exactly one verb, found: ${keys.join(', ')}`);
        }
      }
      spec.steps.push({
        id,
        action: step.action || null,
        text: step.text,
        screenshot: step.screenshot || null,
        timeout: step.timeout || null,
        optional: !!step.optional,
        capture: step.capture || null,
        expect: normList(step.expect),
      });
    });
  }

  // In a spec (intent), `expected:` may be free-text natural language; discovery
  // turns it into structured assertions. Only enforce assertion shape for the
  // deterministic instructions format.
  if (mode === 'instructions') {
    spec.expected.forEach((a, i) => {
      if (!a || typeof a !== 'object') {
        at(`expected #${i + 1} must be a mapping`);
        return;
      }
      const keys = Object.keys(a).filter((k) => ASSERT_KEYS.includes(k));
      if (keys.length === 0) at(`expected #${i + 1} has no known assertion (${ASSERT_KEYS.join(', ')})`);
    });
  }

  return { spec, errors };
}

function normList(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

// Load + validate a spec file by id from the specs (or reusable) dir.
function loadById(ctx, id, { reusable = false, mode = 'spec' } = {}) {
  const dirName = reusable ? 'reusable' : 'specs';
  const file = ctx.file(dirName, `${id}.yaml`);
  if (!fsu.exists(file)) throw new Error(`spec not found: ${file}`);
  const doc = fsu.readYAML(file);
  const { spec, errors } = validate(doc, { mode, source: path.basename(file) });
  if (errors.length) throw new Error(`Invalid spec ${id}:\n  - ${errors.join('\n  - ')}`);
  return spec;
}

// Load instructions for a test, preferring the latest healed version.
function loadInstructions(ctx, id) {
  const versioning = require('./versioning');
  const healed = versioning.latestHealed(ctx, id);
  const file = healed || ctx.file('instructions', `${id}.yaml`);
  if (!fsu.exists(file)) return null;
  const doc = fsu.readYAML(file);
  const { spec, errors } = validate(doc, { mode: 'instructions', source: path.basename(file) });
  if (errors.length) throw new Error(`Invalid instructions ${id}:\n  - ${errors.join('\n  - ')}`);
  spec._source = file;
  return spec;
}

module.exports = { validate, loadById, loadInstructions, ACTION_KEYS, ASSERT_KEYS, normList };

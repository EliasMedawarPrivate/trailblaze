'use strict';

const spec = require('./spec');

// Resolve a test's `requires:` chain into an ordered, deduped execution list of
// reusable specs/instructions that must run before the test. Detects cycles.
//
// loader(id) must return a spec-like object with { id, requires: [] }.
// Returns an array of ids in execution order (dependencies first), excluding the
// root id itself.
function resolveChain(rootId, loader) {
  const order = [];
  const seen = new Set();
  const visiting = new Set();

  function visit(id, stack) {
    if (seen.has(id)) return;
    if (visiting.has(id)) {
      throw new Error(`circular dependency detected: ${[...stack, id].join(' -> ')}`);
    }
    visiting.add(id);
    const node = loader(id);
    const reqs = (node && node.requires) || [];
    for (const dep of reqs) visit(dep, [...stack, id]);
    visiting.delete(id);
    if (!seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }

  const root = loader(rootId);
  for (const dep of (root && root.requires) || []) visit(dep, [rootId]);
  return order; // dependencies only, in run order
}

// Convenience: build a loader from an ai-tests context. For EXECUTION we need a
// dependency's deterministic INSTRUCTIONS, so those are preferred; we fall back
// to a reusable spec, then a regular spec, only to read the `requires` graph
// (e.g. when computing the chain before everything is discovered).
function makeLoader(ctx) {
  const cache = {};
  return function load(id) {
    if (cache[id]) return cache[id];
    let s = null;
    try {
      s = spec.loadInstructions(ctx, id); // deterministic, executable
    } catch {
      s = null;
    }
    if (!s) {
      try {
        s = spec.loadById(ctx, id, { reusable: true });
      } catch {
        try {
          s = spec.loadById(ctx, id, { reusable: false });
        } catch {
          s = null;
        }
      }
    }
    if (!s) throw new Error(`required test "${id}" not found as instructions, reusable/, or specs/`);
    cache[id] = s;
    return s;
  };
}

module.exports = { resolveChain, makeLoader };

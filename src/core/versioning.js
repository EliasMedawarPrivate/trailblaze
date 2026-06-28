'use strict';

const path = require('path');
const fs = require('fs');
const fsu = require('../util/fs');

// Healed instruction files are named: <id>.v<N>.healed.yaml in the healed/ dir.

function healedName(id, version) {
  return `${id}.v${version}.healed.yaml`;
}

function parseHealed(file, id) {
  const base = path.basename(file);
  const m = base.match(new RegExp(`^${escapeRe(id)}\\.v(\\d+)\\.healed\\.yaml$`));
  return m ? parseInt(m[1], 10) : null;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// List all healed versions for an id, sorted ascending.
function listVersions(ctx, id) {
  const dir = ctx.dir('healed');
  if (!fsu.exists(dir)) return [];
  return fs
    .readdirSync(dir)
    .map((f) => ({ file: path.join(dir, f), version: parseHealed(f, id) }))
    .filter((x) => x.version != null)
    .sort((a, b) => a.version - b.version);
}

function latestVersionNumber(ctx, id) {
  const versions = listVersions(ctx, id);
  return versions.length ? versions[versions.length - 1].version : 1; // base instructions are v1
}

function latestHealed(ctx, id) {
  const versions = listVersions(ctx, id);
  return versions.length ? versions[versions.length - 1].file : null;
}

function nextVersion(ctx, id) {
  return latestVersionNumber(ctx, id) + 1;
}

// Write a new healed version file; returns { file, version }.
function writeHealed(ctx, id, instructionDoc, healingMeta) {
  const version = nextVersion(ctx, id);
  const doc = Object.assign({}, instructionDoc, {
    healing: Object.assign({ baseVersion: version - 1, version }, healingMeta),
  });
  const file = ctx.file('healed', healedName(id, version));
  fsu.writeYAML(file, doc);
  return { file, version };
}

// Compute a per-step diff between two instruction docs (UI fields only).
// Returns [{ stepId, field, from, to }].
function diffInstructions(oldDoc, newDoc) {
  const changes = [];
  const oldSteps = indexById(oldDoc.steps || []);
  const newSteps = indexById(newDoc.steps || []);
  for (const id of Object.keys(newSteps)) {
    const a = oldSteps[id];
    const b = newSteps[id];
    if (!a) {
      changes.push({ stepId: id, field: 'step', from: '(none)', to: '(added)' });
      continue;
    }
    walk(a.action, b.action, `action`, id, changes);
  }
  return changes;
}

function indexById(steps) {
  const out = {};
  for (const s of steps) out[s.id] = s;
  return out;
}

function walk(a, b, prefix, stepId, changes) {
  if (isObj(a) && isObj(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) walk(a[k], b[k], `${prefix}.${k}`, stepId, changes);
  } else if (JSON.stringify(a) !== JSON.stringify(b)) {
    changes.push({ stepId, field: prefix, from: fmt(a), to: fmt(b) });
  }
}

function isObj(v) {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}
function fmt(v) {
  return v === undefined ? '(none)' : typeof v === 'object' ? JSON.stringify(v) : String(v);
}

module.exports = {
  healedName,
  parseHealed,
  listVersions,
  latestVersionNumber,
  latestHealed,
  nextVersion,
  writeHealed,
  diffInstructions,
};

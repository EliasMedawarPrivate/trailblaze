'use strict';

const path = require('path');
const fsu = require('../util/fs');

// Helpers for per-run artifact paths (screenshots, traces, videos, logs, dom).
// A "run" is identified by a timestamp slug provided by the caller (so it is
// deterministic / injectable for tests).

function runPaths(ctx, runId) {
  const base = ctx.dir('artifacts');
  return {
    screenshotDir: path.join(base, 'screenshots', runId),
    traceFile: path.join(base, 'traces', `${runId}.zip`),
    domDir: path.join(base, 'dom', runId),
    logFile: path.join(base, 'logs', `${runId}.log`),
    videoDir: path.join(base, 'videos'),
  };
}

function screenshotPath(ctx, runId, testId, stepId, when) {
  const dir = path.join(ctx.dir('artifacts'), 'screenshots', runId);
  fsu.ensureDir(dir);
  return path.join(dir, `${testId}__${stepId}__${when}.png`);
}

function writeDom(ctx, runId, testId, stepId, html) {
  const dir = path.join(ctx.dir('artifacts'), 'dom', runId);
  fsu.ensureDir(dir);
  const file = path.join(dir, `${testId}__${stepId}.html`);
  fsu.writeText(file, html);
  return file;
}

function writeLog(ctx, runId, lines) {
  const file = path.join(ctx.dir('artifacts'), 'logs', `${runId}.log`);
  fsu.writeText(file, (lines || []).join('\n') + '\n');
  return file;
}

// Relative path from a report (in reports/runs/) to an artifact, for linking.
function relFromReport(ctx, absPath) {
  if (!absPath) return null;
  const reportsRunsDir = path.join(ctx.dir('reports'), 'runs');
  return path.relative(reportsRunsDir, absPath).split(path.sep).join('/');
}

module.exports = { runPaths, screenshotPath, writeDom, writeLog, relFromReport };

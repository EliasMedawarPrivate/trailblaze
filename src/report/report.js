'use strict';

const path = require('path');
const fsu = require('../util/fs');
const artifacts = require('../runner/artifacts');
const T = require('./templates');

// Render + persist a standalone HTML report for a run result, refresh
// reports/latest.html, and regenerate reports/index.html (run history).
function writeReport(ctx, result) {
  const html = renderRun(ctx, result);
  const runsDir = path.join(ctx.dir('reports'), 'runs');
  const file = path.join(runsDir, `${result.runId}.html`);
  fsu.writeText(file, html);

  // latest.html is a copy that links back to the canonical run report
  fsu.writeText(path.join(ctx.dir('reports'), 'latest.html'), html);

  // update history index
  const indexFile = path.join(ctx.dir('reports'), 'index.json');
  const history = fsu.readJSON(indexFile, { runs: [] });
  history.runs.unshift({
    runId: result.runId,
    id: result.id,
    name: result.name,
    status: result.status,
    profile: result.profile,
    durationMs: result.durationMs,
    startedAt: result.startedAt,
    mode: result.mode,
    healed: !!(result.healing && result.healing.healed),
    report: `runs/${result.runId}.html`,
  });
  history.runs = history.runs.slice(0, 500);
  fsu.writeJSON(indexFile, history);
  fsu.writeText(path.join(ctx.dir('reports'), 'index.html'), renderIndex(history));

  return file;
}

function renderRun(ctx, r) {
  const counts = countSteps(r);
  const cards = `
  <div class="grid">
    <div class="card"><div class="k">Status</div><div class="v">${T.badge(r.status)}</div></div>
    <div class="card"><div class="k">Duration</div><div class="v">${T.fmtMs(r.durationMs)}</div></div>
    <div class="card"><div class="k">Profile</div><div class="v">${T.esc(r.profile)}</div></div>
    <div class="card"><div class="k">Environment</div><div class="v">${T.esc(r.environment)}</div></div>
    <div class="card"><div class="k">Passed</div><div class="v">${counts.passed}</div></div>
    <div class="card"><div class="k">Failed</div><div class="v">${counts.failed}</div></div>
    <div class="card"><div class="k">Skipped</div><div class="v">${counts.skipped}</div></div>
    <div class="card"><div class="k">Mode</div><div class="v">${T.esc(r.mode)}</div></div>
  </div>`;

  const meta = `
  <div class="section">
    <div class="kvs">
      <span class="chip">test: <code>${T.esc(r.id)}</code></span>
      <span class="chip">version: v${T.esc(r.version)}</span>
      <span class="chip">started: ${T.esc(r.startedAt)}</span>
      <span class="chip">baseURL: ${T.esc(r.baseURL)}</span>
      <span class="chip">locale: ${T.esc(r.locale)}</span>
      ${r.source ? `<span class="chip">source: <code>${T.esc(r.source)}</code></span>` : ''}
    </div>
    ${r.dependencies && r.dependencies.length ? `<p class="muted" style="margin:10px 0 0">Reused: ${r.dependencies.map((d) => `<code>${T.esc(d)}</code>`).join(', ')}</p>` : ''}
  </div>`;

  const failure = r.failure
    ? `<div class="section"><h2>Failure</h2><div class="fail-box">
        <div><strong>Step:</strong> <code>${T.esc(r.failure.stepId || '—')}</code></div>
        ${r.failure.expected ? `<div><strong>Action:</strong> <code>${T.esc(r.failure.expected)}</code></div>` : ''}
        ${r.failure.selector ? `<div><strong>Selector:</strong> <code>${T.esc(r.failure.selector)}</code></div>` : ''}
        ${r.failure.message ? `<div><strong>Error:</strong> ${T.esc(r.failure.message)}</div>` : ''}
        ${r.failure.url ? `<div><strong>URL:</strong> ${T.esc(r.failure.url)}</div>` : ''}
        ${r.failure.dom ? `<div><strong>DOM:</strong> <a href="${T.esc(r.failure.dom)}">snapshot</a></div>` : ''}
        ${r.failure.screenshot ? `<div class="thumbs"><a href="${T.esc(r.failure.screenshot)}"><img src="${T.esc(r.failure.screenshot)}"/></a></div>` : ''}
      </div></div>`
    : '';

  const healing = r.healing && r.healing.healed
    ? `<div class="section"><h2>Auto-Healing</h2><div class="heal-box">
        <div>${T.badge('healed')} new version <strong>v${T.esc(r.healing.version)}</strong> · confidence ${T.esc(r.healing.proposal ? r.healing.proposal.confidence : '')}</div>
        ${r.healing.proposal ? `<div><strong>Cause:</strong> ${T.esc(r.healing.proposal.cause)}</div>` : ''}
        ${r.healing.proposal ? `<div><strong>Recommendation:</strong> ${T.esc(r.healing.proposal.recommendation || '')}</div>` : ''}
        ${renderDiff(r.healing.changes)}
      </div></div>`
    : r.healing && r.healing.attempted
    ? `<div class="section"><h2>Auto-Healing</h2><div class="heal-box">Attempted but not applied — ${T.esc(r.healing.reason || 'see logs')}. Human review recommended.</div></div>`
    : '';

  const stepsRows = r.steps
    .map(
      (s) => `<tr>
      <td><span class="dot ${s.status}"></span>${T.esc(s.group === 'main' ? '' : s.group + ' / ')}<code>${T.esc(s.id)}</code></td>
      <td>${T.esc(s.label || s.verb || '')}</td>
      <td>${T.badge(s.status)}</td>
      <td class="mono">${T.fmtMs(s.durationMs)}</td>
      <td>${(s.screenshots || []).map((p) => `<a href="${T.esc(p)}"><img src="${T.esc(p)}" style="height:48px;border-radius:4px;border:1px solid var(--border)"/></a>`).join(' ')}</td>
      ${s.error ? `<td class="mono" style="color:var(--fail)">${T.esc(s.error)}</td>` : '<td></td>'}
    </tr>`
    )
    .join('');

  const stepsTable = `<div class="section"><h2>Steps</h2>
    <table><thead><tr><th>Step</th><th>Action</th><th>Status</th><th>Time</th><th>Shots</th><th>Error</th></tr></thead>
    <tbody>${stepsRows || '<tr><td colspan="6" class="muted">no steps</td></tr>'}</tbody></table></div>`;

  const assertRows = (r.assertions || [])
    .map(
      (a) => `<tr><td>${T.esc(a.label || a.type)}</td><td>${T.badge(a.status)}</td>
      ${a.error ? `<td class="mono" style="color:var(--fail)">${T.esc(a.error)}</td>` : '<td></td>'}</tr>`
    )
    .join('');
  const assertTable = (r.assertions || []).length
    ? `<div class="section"><h2>Assertions</h2><table><thead><tr><th>Assertion</th><th>Status</th><th>Detail</th></tr></thead><tbody>${assertRows}</tbody></table></div>`
    : '';

  const artifactsBox = renderArtifacts(ctx, r);

  return T.page(`Run · ${r.name}`, cards + meta + failure + healing + stepsTable + assertTable + artifactsBox);
}

function renderArtifacts(ctx, r) {
  const links = [];
  if (r.artifacts.trace) links.push(`<a href="${T.esc(rel(ctx, r.artifacts.trace))}">Playwright trace</a>`);
  if (r.artifacts.logFile) links.push(`<a href="${T.esc(rel(ctx, r.artifacts.logFile))}">Console log</a>`);
  if (r.artifacts.video) links.push(`<a href="${T.esc(rel(ctx, r.artifacts.video))}">Video</a>`);
  if (!links.length) return '';
  return `<div class="section"><h2>Artifacts</h2><div class="kvs">${links.map((l) => `<span class="chip">${l}</span>`).join('')}</div></div>`;
}

function rel(ctx, p) {
  if (!p) return p;
  if (!path.isAbsolute(p)) return p;
  return artifacts.relFromReport(ctx, p);
}

function renderDiff(changes) {
  if (!changes || !changes.length) return '';
  return `<table style="margin-top:8px"><thead><tr><th>Step</th><th>Field</th><th>From → To</th></tr></thead><tbody>${changes
    .map(
      (c) => `<tr><td><code>${T.esc(c.stepId)}</code></td><td class="mono">${T.esc(c.field)}</td>
      <td class="diff mono"><span class="from">${T.esc(c.from)}</span> → <span class="to">${T.esc(c.to)}</span></td></tr>`
    )
    .join('')}</tbody></table>`;
}

function countSteps(r) {
  const c = { passed: 0, failed: 0, skipped: 0 };
  for (const s of r.steps) c[s.status] = (c[s.status] || 0) + 1;
  return c;
}

function renderIndex(history) {
  const rows = history.runs
    .map(
      (run) => `<tr>
      <td>${T.esc(run.startedAt)}</td>
      <td><code>${T.esc(run.id)}</code></td>
      <td>${T.esc(run.profile || '')}</td>
      <td>${T.esc(run.mode || '')}</td>
      <td>${T.badge(run.status)}${run.healed ? ' ' + T.badge('healed') : ''}</td>
      <td class="mono">${T.fmtMs(run.durationMs)}</td>
      <td><a href="${T.esc(run.report)}">open</a></td>
    </tr>`
    )
    .join('');
  const body = `
  <p class="muted">All runs, newest first. <a href="latest.html">Latest run →</a> · <a href="../board/index.html">Board →</a></p>
  <div class="section"><table>
    <thead><tr><th>When</th><th>Test</th><th>Profile</th><th>Mode</th><th>Status</th><th>Duration</th><th>Report</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="7" class="muted">no runs yet</td></tr>'}</tbody>
  </table></div>`;
  return T.page('Run History', body);
}

module.exports = { writeReport, renderRun, renderIndex };

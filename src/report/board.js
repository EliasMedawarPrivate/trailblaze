'use strict';

const path = require('path');
const fsu = require('../util/fs');
const T = require('./templates');

// The persistent dashboard. Only board-data.json (+ a board-data.js mirror so it
// loads from file://) is rewritten per run. board/index.html is generated once
// and renders client-side from window.__BOARD__.

function update(ctx, result, extra = {}) {
  const boardDir = ctx.dir('board');
  const dataFile = path.join(boardDir, 'board-data.json');
  const data = fsu.readJSON(dataFile, { updatedAt: null, tests: [] });

  const healed = !!(result.healing && result.healing.healed);
  const requiresReview = !!(result.healing && result.healing.attempted && !healed) || (result.status === 'failed' && !healed);

  const entry = {
    id: result.id,
    name: result.name,
    profile: result.profile,
    status: result.status,
    lastRun: result.startedAt,
    durationMs: result.durationMs,
    mode: result.mode,
    dependencies: result.dependencies || [],
    reused: result.reused || [],
    latestReport: `../reports/runs/${result.runId}.html`,
    autoHealed: healed,
    healedVersion: healed ? result.healing.version : result.version || 1,
    unstable: computeUnstable(data, result),
    requiresReview,
  };

  const idx = data.tests.findIndex((t) => t.id === result.id);
  if (idx === -1) data.tests.push(entry);
  else data.tests[idx] = Object.assign({}, data.tests[idx], entry);

  data.updatedAt = result.startedAt;
  fsu.writeJSON(dataFile, data);
  // file:// friendly mirror
  fsu.writeText(path.join(boardDir, 'board-data.js'), `window.__BOARD__ = ${JSON.stringify(data, null, 2)};\n`);

  // generate index.html once (data-driven; not regenerated unless missing/forced)
  const indexFile = path.join(boardDir, 'index.html');
  if (!fsu.exists(indexFile) || extra.regenerate) fsu.writeText(indexFile, renderBoardShell());

  return dataFile;
}

// crude instability heuristic: flips between pass/fail across recent runs
function computeUnstable(data, result) {
  const prev = data.tests.find((t) => t.id === result.id);
  if (!prev) return false;
  return prev.status !== result.status && (prev.status === 'failed' || result.status === 'failed');
}

function renderBoardShell() {
  const body = `
  <p class="muted">Persistent test board. Updated after every run from <code>board-data.json</code>.
   <a href="../reports/index.html">Run history →</a></p>
  <div class="grid" id="summary"></div>
  <div class="controls">
    <input id="q" placeholder="filter tests…"/>
    <select id="statusFilter">
      <option value="">all statuses</option>
      <option value="passed">passed</option>
      <option value="failed">failed</option>
      <option value="skipped">skipped</option>
    </select>
    <label class="muted"><input type="checkbox" id="reviewOnly"/> needs review only</label>
  </div>
  <div class="section"><table id="tbl">
    <thead><tr>
      <th>Test</th><th>Status</th><th>Profile</th><th>Last run</th><th>Duration</th>
      <th>Dependencies</th><th>Healed</th><th>Flags</th><th>Report</th>
    </tr></thead>
    <tbody></tbody>
  </table></div>
  <p class="muted" id="updated"></p>`;

  const script = `
  const data = window.__BOARD__ || { tests: [], updatedAt: null };
  const tests = data.tests || [];
  function badge(s){return '<span class="badge '+s+'">'+s+'</span>';}
  function fmtMs(ms){if(ms==null)return '—';return ms<1000?ms+' ms':(ms/1000).toFixed(2)+' s';}
  function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
  function summary(){
    const c={passed:0,failed:0,skipped:0},flags={healed:0,unstable:0,review:0};
    tests.forEach(t=>{c[t.status]=(c[t.status]||0)+1;if(t.autoHealed)flags.healed++;if(t.unstable)flags.unstable++;if(t.requiresReview)flags.review++;});
    const card=(k,v)=>'<div class="card"><div class="k">'+k+'</div><div class="v">'+v+'</div></div>';
    document.getElementById('summary').innerHTML=
      card('Tests',tests.length)+card('Passed',c.passed||0)+card('Failed',c.failed||0)+
      card('Auto-healed',flags.healed)+card('Unstable',flags.unstable)+card('Needs review',flags.review);
  }
  function render(){
    const q=document.getElementById('q').value.toLowerCase();
    const sf=document.getElementById('statusFilter').value;
    const ro=document.getElementById('reviewOnly').checked;
    const rows=tests.filter(t=>(!q||(t.id+t.name).toLowerCase().includes(q))&&(!sf||t.status===sf)&&(!ro||t.requiresReview))
    .map(t=>{
      const flags=[];if(t.unstable)flags.push('<span class="badge skipped">unstable</span>');
      if(t.requiresReview)flags.push('<span class="badge failed">review</span>');
      return '<tr><td><code>'+esc(t.id)+'</code><div class="muted">'+esc(t.name||'')+'</div></td>'+
        '<td>'+badge(t.status)+'</td><td>'+esc(t.profile||'')+'</td>'+
        '<td class="mono">'+esc(t.lastRun||'')+'</td><td class="mono">'+fmtMs(t.durationMs)+'</td>'+
        '<td>'+(t.dependencies||[]).map(d=>'<span class="chip">'+esc(d)+'</span>').join(' ')+'</td>'+
        '<td>'+(t.autoHealed?badge('healed')+' v'+esc(t.healedVersion):'v'+esc(t.healedVersion||1))+'</td>'+
        '<td>'+flags.join(' ')+'</td>'+
        '<td><a href="'+esc(t.latestReport||'#')+'">open</a></td></tr>';
    }).join('');
    document.querySelector('#tbl tbody').innerHTML=rows||'<tr><td colspan="9" class="muted">no tests yet — run discovery</td></tr>';
  }
  ['q','statusFilter','reviewOnly'].forEach(id=>document.getElementById(id).addEventListener('input',render));
  document.getElementById('updated').textContent='Updated: '+(data.updatedAt||'never');
  summary();render();`;

  return T.page('Test Board', body, {
    extraHead: '<script src="board-data.js"></script>',
    extraScript: script,
  });
}

module.exports = { update, renderBoardShell };

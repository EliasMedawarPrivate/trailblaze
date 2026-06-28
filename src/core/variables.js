'use strict';

// Runtime variable engine. Resolves {{...}} placeholders against a scope:
//   {{random.*}}   generated values (seedable for deterministic dry-runs)
//   {{static.X}}   from data/test-data.yaml `static:` and spec `data:`
//   {{env.X}}      process.env.X
//   {{steps.<id>.<field>}}  values captured by earlier steps
//   {{vars.<name>}} / {{<name>}}  values in the current scope / spec data
//
// `ai.*` placeholders are intentionally NOT resolved here — they require the AI
// layer (discovery/heal) and are passed through untouched during replay.

// Small seedable PRNG (mulberry32) so dry-runs are reproducible.
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ADJ = ['Acme', 'Globex', 'Initech', 'Umbrella', 'Stark', 'Wonka', 'Wayne', 'Hooli', 'Soylent', 'Vehement'];
const NOUN = ['Wattle', 'Cobalt', 'Pioneer', 'Summit', 'Harbor', 'Vertex', 'Quantum', 'Meridian', 'Atlas', 'Nimbus'];
const SUFFIX = ['GmbH', 'AG', 'Ltd', 'Inc', 'LLC', 'SA'];
const FIRST = ['Alex', 'Sam', 'Jordan', 'Taylor', 'Morgan', 'Casey', 'Riley', 'Jamie', 'Quinn', 'Avery'];
const LAST = ['Meyer', 'Keller', 'Brunner', 'Frei', 'Stadler', 'Wenger', 'Roth', 'Graf', 'Baumann', 'Suter'];

class VariableScope {
  constructor({ seed = 1, statics = {}, env = process.env } = {}) {
    this.rng = makeRng(seed);
    this.statics = statics;
    this.env = env;
    this.vars = {}; // {{vars.x}} and spec data values
    this.steps = {}; // captured per-step: { stepId: { field: value } }
    this._cache = {}; // memoize random.* per key so repeated refs are stable in a run
  }

  setVar(name, value) {
    this.vars[name] = value;
  }

  setData(data) {
    if (!data) return;
    for (const [k, v] of Object.entries(data)) {
      // resolve nested placeholders in data values eagerly so {{companyName}} works
      this.vars[k] = this.resolve(v);
    }
  }

  capture(stepId, field, value) {
    if (!this.steps[stepId]) this.steps[stepId] = {};
    this.steps[stepId][field] = value;
  }

  random(kind) {
    const r = () => this.rng();
    const pick = (arr) => arr[Math.floor(r() * arr.length)];
    switch (kind) {
      case 'companyName':
        return `${pick(ADJ)} ${pick(NOUN)} ${pick(SUFFIX)}`;
      case 'firstName':
        return pick(FIRST);
      case 'lastName':
        return pick(LAST);
      case 'fullName':
        return `${pick(FIRST)} ${pick(LAST)}`;
      case 'email': {
        const n = Math.floor(r() * 100000);
        return `${pick(FIRST).toLowerCase()}.${pick(LAST).toLowerCase()}+${n}@example.com`;
      }
      case 'uuid': {
        const hex = '0123456789abcdef';
        let s = '';
        for (let i = 0; i < 32; i++) s += hex[Math.floor(r() * 16)];
        return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20, 32)}`;
      }
      case 'number':
        return Math.floor(r() * 1000000);
      case 'date': {
        // deterministic-ish ISO date derived from rng (no Date.now dependence)
        const y = 2020 + Math.floor(r() * 6);
        const m = 1 + Math.floor(r() * 12);
        const d = 1 + Math.floor(r() * 28);
        const p = (x) => String(x).padStart(2, '0');
        return `${y}-${p(m)}-${p(d)}`;
      }
      case 'phone':
        return `+41 ${Math.floor(10 + r() * 89)} ${Math.floor(100 + r() * 899)} ${Math.floor(10 + r() * 89)} ${Math.floor(10 + r() * 89)}`;
      default:
        return `${kind}-${Math.floor(r() * 100000)}`;
    }
  }

  resolveToken(token) {
    const t = token.trim();
    if (t.startsWith('random.')) {
      const key = t.slice('random.'.length);
      if (!(t in this._cache)) this._cache[t] = this.random(key);
      return this._cache[t];
    }
    if (t.startsWith('static.')) return getPath(this.statics, t.slice('static.'.length));
    if (t.startsWith('env.')) return this.env[t.slice('env.'.length)];
    if (t.startsWith('steps.')) return getPath(this.steps, t.slice('steps.'.length));
    if (t.startsWith('vars.')) return getPath(this.vars, t.slice('vars.'.length));
    if (t.startsWith('ai.')) return '{{' + t + '}}'; // pass through; AI layer handles it
    // bare name -> look in vars, then statics
    if (t in this.vars) return this.vars[t];
    if (t in this.statics) return this.statics[t];
    return undefined;
  }

  // Resolve all {{...}} in a string (or recurse into objects/arrays).
  resolve(value) {
    if (value == null) return value;
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    if (Array.isArray(value)) return value.map((v) => this.resolve(v));
    if (typeof value === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(value)) out[k] = this.resolve(v);
      return out;
    }
    if (typeof value !== 'string') return value;

    // whole-string single token -> preserve type (numbers etc.)
    const whole = value.match(/^\{\{\s*([^}]+?)\s*\}\}$/);
    if (whole) {
      const r = this.resolveToken(whole[1]);
      return r === undefined ? value : r;
    }
    return value.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (m, tok) => {
      const r = this.resolveToken(tok);
      return r === undefined ? m : String(r);
    });
  }

  snapshot() {
    return { vars: { ...this.vars }, steps: JSON.parse(JSON.stringify(this.steps)) };
  }
}

function getPath(obj, path) {
  let cur = obj;
  for (const part of path.split('.')) {
    if (cur == null) return undefined;
    cur = cur[part];
  }
  return cur;
}

module.exports = { VariableScope, makeRng };

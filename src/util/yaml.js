'use strict';

/*
 * Minimal, dependency-free YAML subset parser + dumper.
 *
 * Supported (the subset Trailblaze uses):
 *   - block mappings (indentation-based nesting)
 *   - block sequences ("- item"), indented under a key OR at the key's indent
 *   - sequence items that are mappings ("- id: x" + deeper continuation lines)
 *   - flow mappings  { a: b, c: { d: e } }
 *   - flow sequences [a, b, c]
 *   - scalars: plain, 'single', "double" quoted; numbers; true/false; null/~
 *   - "#" comments (full-line and inline when preceded by whitespace, outside quotes)
 *
 * NOT supported (intentionally — keeps it small & Node-16 safe):
 *   - block scalars (| >), anchors/aliases, multi-document streams, tags.
 * The Skill documents this supported subset.
 */

// ---------------------------------------------------------------- parse

function parse(text) {
  if (text == null) return null;
  const lines = preprocess(text);
  if (lines.length === 0) return null;
  const [value] = parseBlock(lines, 0, lines[0].indent);
  return value;
}

// Strip comments + blank lines, compute indentation per line.
function preprocess(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const stripped = stripComment(raw);
    if (stripped.trim() === '') continue;
    const indent = stripped.length - stripped.trimStart().length;
    out.push({ indent, content: stripped.trim() });
  }
  return out;
}

function stripComment(line) {
  let inS = false; // single quote
  let inD = false; // double quote
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inD) inS = !inS;
    else if (ch === '"' && !inS) inD = !inD;
    else if (ch === '#' && !inS && !inD) {
      // a comment must be at start or preceded by whitespace
      if (i === 0 || /\s/.test(line[i - 1])) return line.slice(0, i);
    }
  }
  return line;
}

// Parse a block starting at lines[i] whose members sit at `indent`.
// Returns [value, nextIndex].
function parseBlock(lines, i, indent) {
  if (i >= lines.length) return [null, i];
  if (lines[i].content.startsWith('- ') || lines[i].content === '-') {
    return parseSeq(lines, i, indent);
  }
  return parseMap(lines, i, indent);
}

function parseSeq(lines, i, indent) {
  const arr = [];
  while (i < lines.length && lines[i].indent === indent) {
    const line = lines[i];
    if (!(line.content === '-' || line.content.startsWith('- '))) break;
    const after = line.content === '-' ? '' : line.content.slice(2);
    if (after === '') {
      // nested block on the following deeper lines
      i++;
      if (i < lines.length && lines[i].indent > indent) {
        const [val, ni] = parseBlock(lines, i, lines[i].indent);
        arr.push(val);
        i = ni;
      } else {
        arr.push(null);
      }
    } else if (isMapEntry(after)) {
      // "- key: ..." — a mapping item; its first key sits at (indent + 2),
      // continuation lines are deeper than the dash indent.
      const contentCol = indent + 2;
      const sub = [{ indent: contentCol, content: after }];
      i++;
      while (i < lines.length && lines[i].indent > indent) {
        sub.push(lines[i]);
        i++;
      }
      const [val] = parseBlock(sub, 0, contentCol);
      arr.push(val);
    } else {
      // scalar (or flow) item on a single line
      arr.push(parseValue(after));
      i++;
    }
  }
  return [arr, i];
}

function parseMap(lines, i, indent) {
  const obj = {};
  while (i < lines.length && lines[i].indent === indent) {
    const line = lines[i];
    if (line.content === '-' || line.content.startsWith('- ')) break;
    const { key, rest } = splitKey(line.content);
    if (rest === '') {
      // value is a child block (deeper indent) OR a same-indent sequence
      i++;
      const childLines = [];
      while (i < lines.length) {
        const l = lines[i];
        const isChild =
          l.indent > indent ||
          (l.indent === indent && (l.content === '-' || l.content.startsWith('- ')));
        if (!isChild) break;
        childLines.push(l);
        i++;
      }
      if (childLines.length === 0) {
        obj[key] = null;
      } else {
        const [val] = parseBlock(childLines, 0, childLines[0].indent);
        obj[key] = val;
      }
    } else {
      obj[key] = parseValue(rest);
      i++;
    }
  }
  return [obj, i];
}

function isMapEntry(s) {
  // looks like "key: ..." but not a flow value
  if (s.startsWith('{') || s.startsWith('[')) return false;
  const idx = topLevelColon(s);
  return idx !== -1;
}

// Index of the first ":" that terminates a key (followed by space or EOL),
// ignoring quotes and flow nesting. -1 if none.
function topLevelColon(s) {
  let inS = false;
  let inD = false;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'" && !inD) inS = !inS;
    else if (ch === '"' && !inS) inD = !inD;
    else if (!inS && !inD) {
      if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') depth--;
      else if (ch === ':' && depth === 0) {
        if (i + 1 >= s.length || s[i + 1] === ' ') return i;
      }
    }
  }
  return -1;
}

function splitKey(s) {
  const idx = topLevelColon(s);
  if (idx === -1) return { key: unquote(s.trim()), rest: '' };
  const key = unquote(s.slice(0, idx).trim());
  const rest = s.slice(idx + 1).trim();
  return { key, rest };
}

// ---------------------------------------------------------------- values

function parseValue(s) {
  s = s.trim();
  if (s === '') return null;
  if (s[0] === '{' || s[0] === '[') return parseFlow(s);
  return parseScalar(s);
}

function parseFlow(s) {
  const pos = { i: 0 };
  const v = parseFlowValue(s, pos);
  return v;
}

function skipWs(s, pos) {
  while (pos.i < s.length && /\s/.test(s[pos.i])) pos.i++;
}

function parseFlowValue(s, pos) {
  skipWs(s, pos);
  const ch = s[pos.i];
  if (ch === '{') return parseFlowMap(s, pos);
  if (ch === '[') return parseFlowSeq(s, pos);
  if (ch === '"' || ch === "'") return parseQuotedAt(s, pos);
  return parseFlowPlain(s, pos);
}

function parseFlowMap(s, pos) {
  const obj = {};
  pos.i++; // consume {
  skipWs(s, pos);
  if (s[pos.i] === '}') {
    pos.i++;
    return obj;
  }
  while (pos.i < s.length) {
    skipWs(s, pos);
    let key;
    if (s[pos.i] === '"' || s[pos.i] === "'") key = parseQuotedAt(s, pos);
    else key = readFlowToken(s, pos, ':,}');
    skipWs(s, pos);
    if (s[pos.i] === ':') pos.i++;
    const val = parseFlowValue(s, pos);
    obj[typeof key === 'string' ? key : String(key)] = val;
    skipWs(s, pos);
    if (s[pos.i] === ',') {
      pos.i++;
      continue;
    }
    if (s[pos.i] === '}') {
      pos.i++;
      break;
    }
    break;
  }
  return obj;
}

function parseFlowSeq(s, pos) {
  const arr = [];
  pos.i++; // consume [
  skipWs(s, pos);
  if (s[pos.i] === ']') {
    pos.i++;
    return arr;
  }
  while (pos.i < s.length) {
    const val = parseFlowValue(s, pos);
    arr.push(val);
    skipWs(s, pos);
    if (s[pos.i] === ',') {
      pos.i++;
      continue;
    }
    if (s[pos.i] === ']') {
      pos.i++;
      break;
    }
    break;
  }
  return arr;
}

function parseQuotedAt(s, pos) {
  const q = s[pos.i];
  pos.i++;
  let out = '';
  while (pos.i < s.length) {
    const ch = s[pos.i];
    if (ch === '\\' && q === '"') {
      const n = s[pos.i + 1];
      out += unescapeChar(n);
      pos.i += 2;
      continue;
    }
    if (ch === q) {
      // doubled single-quote escape inside single quotes
      if (q === "'" && s[pos.i + 1] === "'") {
        out += "'";
        pos.i += 2;
        continue;
      }
      pos.i++;
      break;
    }
    out += ch;
    pos.i++;
  }
  return out;
}

function readFlowToken(s, pos, stops) {
  let out = '';
  while (pos.i < s.length && stops.indexOf(s[pos.i]) === -1) {
    out += s[pos.i];
    pos.i++;
  }
  return out.trim();
}

function parseFlowPlain(s, pos) {
  const tok = readFlowToken(s, pos, ',}]');
  return parseScalar(tok);
}

function parseScalar(s) {
  s = s.trim();
  if (s === '' || s === '~' || s === 'null' || s === 'Null' || s === 'NULL') return null;
  if (s === 'true' || s === 'True' || s === 'TRUE') return true;
  if (s === 'false' || s === 'False' || s === 'FALSE') return false;
  if ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === "'" && s[s.length - 1] === "'")) {
    return unquote(s);
  }
  if (/^[-+]?\d+$/.test(s)) return parseInt(s, 10);
  if (/^[-+]?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$/.test(s) && /[.eE]/.test(s)) {
    return parseFloat(s);
  }
  return s;
}

function unquote(s) {
  s = s.trim();
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') {
    return s
      .slice(1, -1)
      .replace(/\\(.)/g, (_, c) => unescapeChar(c));
  }
  if (s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'") {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s;
}

function unescapeChar(c) {
  switch (c) {
    case 'n':
      return '\n';
    case 't':
      return '\t';
    case 'r':
      return '\r';
    case '"':
      return '"';
    case '\\':
      return '\\';
    case '/':
      return '/';
    default:
      return c;
  }
}

// ---------------------------------------------------------------- stringify

function stringify(value) {
  if (value == null) return 'null\n';
  return dump(value, 0).replace(/\n+$/, '') + '\n';
}

function dump(value, indent) {
  const pad = '  '.repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return pad + '[]\n';
    let out = '';
    for (const item of value) {
      if (isContainer(item) && !isEmptyContainer(item)) {
        const inner = dump(item, indent + 1);
        // place "- " then the first line's content, continuation indented
        const innerLines = inner.replace(/\n$/, '').split('\n');
        const firstContent = innerLines[0].slice((indent + 1) * 2);
        out += pad + '- ' + firstContent + '\n';
        for (let k = 1; k < innerLines.length; k++) out += innerLines[k] + '\n';
      } else {
        out += pad + '- ' + scalar(item) + '\n';
      }
    }
    return out;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.length === 0) return pad + '{}\n';
    let out = '';
    for (const key of keys) {
      const v = value[key];
      const k = formatKey(key);
      if (isContainer(v) && !isEmptyContainer(v)) {
        out += pad + k + ':\n' + dump(v, indent + 1);
      } else {
        out += pad + k + ': ' + scalar(v) + '\n';
      }
    }
    return out;
  }
  return pad + scalar(value) + '\n';
}

function isContainer(v) {
  return Array.isArray(v) || isPlainObject(v);
}
function isEmptyContainer(v) {
  return (Array.isArray(v) && v.length === 0) || (isPlainObject(v) && Object.keys(v).length === 0);
}
function isPlainObject(v) {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

function formatKey(k) {
  if (/^[A-Za-z0-9_./-]+$/.test(k)) return k;
  return '"' + String(k).replace(/"/g, '\\"') + '"';
}

function scalar(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return '[]';
  if (typeof v === 'object') return '{}';
  const s = String(v);
  if (needsQuote(s)) return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  return s;
}

function needsQuote(s) {
  if (s === '') return true;
  if (/^[\s]|[\s]$/.test(s)) return true; // leading/trailing space
  if (/[:#\[\]{}",&*!|>%@`]/.test(s)) return true;
  if (/\{\{|\}\}/.test(s)) return true; // template placeholders
  if (/^(true|false|null|~)$/i.test(s)) return true;
  if (/^[-+]?\d/.test(s) && /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return true;
  if (/^[-?:]/.test(s)) return true;
  return false;
}

module.exports = { parse, stringify };

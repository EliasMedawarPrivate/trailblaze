'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('./yaml');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function exists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

function readText(p) {
  return fs.readFileSync(p, 'utf8');
}

function writeText(p, content) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, content);
  return p;
}

function readJSON(p, fallback) {
  if (!exists(p)) return fallback;
  return JSON.parse(readText(p));
}

function writeJSON(p, value) {
  return writeText(p, JSON.stringify(value, null, 2) + '\n');
}

function readYAML(p, fallback) {
  if (!exists(p)) return fallback;
  return yaml.parse(readText(p));
}

function writeYAML(p, value) {
  return writeText(p, yaml.stringify(value));
}

function listFiles(dir, ext) {
  if (!exists(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => !ext || f.endsWith(ext))
    .map((f) => path.join(dir, f));
}

module.exports = {
  ensureDir,
  exists,
  readText,
  writeText,
  readJSON,
  writeJSON,
  readYAML,
  writeYAML,
  listFiles,
};

'use strict';

const path = require('path');
const fsu = require('../util/fs');

// Loads translation JSON files and resolves dotted keys per locale.
// Files are matched to a locale by:
//   1) an explicit { locale: file } map, or
//   2) a filename stem (en.json -> "en", messages.de.json -> "de").
class Translator {
  constructor({ locale = 'en', fallbackLocale = 'en', onMissingKey = 'error' } = {}) {
    this.locale = locale;
    this.fallbackLocale = fallbackLocale;
    this.onMissingKey = onMissingKey; // error | warn | passthrough
    this.byLocale = {}; // locale -> flat map of dottedKey -> string
    this.warnings = [];
  }

  // files: array of paths, or array of { locale, file }
  load(files, baseDir = '.') {
    for (const entry of files || []) {
      let file;
      let locale;
      if (typeof entry === 'string') {
        file = entry;
        locale = localeFromFilename(entry);
      } else {
        file = entry.file;
        locale = entry.locale || localeFromFilename(entry.file);
      }
      const full = path.isAbsolute(file) ? file : path.join(baseDir, file);
      if (!fsu.exists(full)) {
        this.warnings.push(`translation file not found: ${full}`);
        continue;
      }
      const json = fsu.readJSON(full, {});
      const flat = flatten(json);
      this.byLocale[locale] = Object.assign(this.byLocale[locale] || {}, flat);
    }
    return this;
  }

  has(key, locale = this.locale) {
    return !!(this.byLocale[locale] && key in this.byLocale[locale]);
  }

  resolve(key, locale = this.locale) {
    const map = this.byLocale[locale];
    if (map && key in map) return map[key];
    const fb = this.byLocale[this.fallbackLocale];
    if (fb && key in fb) return fb[key];
    // missing
    if (this.onMissingKey === 'error') {
      throw new Error(`Missing translation key "${key}" for locale "${locale}"`);
    }
    if (this.onMissingKey === 'warn') {
      this.warnings.push(`missing translation key "${key}" (${locale})`);
    }
    return key; // passthrough
  }
}

function localeFromFilename(file) {
  const base = path.basename(file).replace(/\.json$/i, '');
  const parts = base.split('.');
  return parts[parts.length - 1]; // en, de, fr ...
}

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

module.exports = { Translator, flatten };

'use strict';

const { Translator, flatten } = require('../src/core/translations');

test('translations: flatten nested json to dotted keys', () => {
  eq(flatten({ common: { save: 'Save' }, a: { b: { c: 'x' } } }), {
    'common.save': 'Save',
    'a.b.c': 'x',
  });
});

test('translations: resolves per locale with fallback', () => {
  const t = new Translator({ locale: 'de', fallbackLocale: 'en', onMissingKey: 'error' });
  t.byLocale.en = { 'common.save': 'Save', 'only.en': 'EN' };
  t.byLocale.de = { 'common.save': 'Speichern' };
  eq(t.resolve('common.save'), 'Speichern');
  eq(t.resolve('only.en'), 'EN'); // fallback to en
});

test('translations: missing key respects policy', () => {
  const err = new Translator({ locale: 'en', onMissingKey: 'error' });
  err.byLocale.en = {};
  throws(() => err.resolve('x.y'));

  const pass = new Translator({ locale: 'en', onMissingKey: 'passthrough' });
  pass.byLocale.en = {};
  eq(pass.resolve('x.y'), 'x.y');
});

test('translations: loads files from disk (example project)', () => {
  const path = require('path');
  const t = new Translator({ locale: 'de' });
  t.load(['src/i18n/en.json', 'src/i18n/de.json'], path.join(__dirname, '..', 'examples'));
  eq(t.resolve('common.save'), 'Speichern');
  eq(t.resolve('customers.new'), 'Neuer Kunde');
});

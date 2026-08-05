'use strict';

const sel = require('../src/core/selectors');
const { Translator } = require('../src/core/translations');

test('selectors: priority picks the highest, rest become fallbacks', () => {
  const d = sel.describe({ testId: 'save', role: 'button', name: 'Save', css: '.x' }, {});
  eq(d.kind, 'testId');
  eq(d.value, 'save');
  eq(d.fallbacks.map((f) => f.kind), ['role', 'css']);
});

test('selectors: string shorthand becomes a css descriptor', () => {
  const d = sel.describe('#email', {});
  eq(d.kind, 'css');
  eq(d.value, '#email');
});

test('selectors: explicit selector maps to css kind', () => {
  const d = sel.describe({ selector: '[data-x]' }, {});
  eq(d.kind, 'css');
  eq(d.value, '[data-x]');
});

test('selectors: translationKey resolves to localized role/name', () => {
  const t = new Translator({ locale: 'de' });
  t.byLocale.de = { 'common.save': 'Speichern' };
  const d = sel.describe({ translationKey: 'common.save', role: 'button' }, { translator: t });
  eq(d.kind, 'role');
  eq(d.value, 'button');
  eq(d.name, 'Speichern');
});

test('selectors: Flutter web semantics labels map to accessible locators', () => {
  const d = sel.describe({ semanticsLabel: 'Sign in', text: 'Sign in' }, {});
  eq(d.kind, 'semanticsLabel');
  eq(sel.toPlaywrightExpr(d), 'page.getByLabel("Sign in")');
});

test('selectors: playwright expressions for each kind', () => {
  eq(sel.toPlaywrightExpr({ kind: 'testId', value: 'save' }), 'page.getByTestId("save")');
  eq(sel.toPlaywrightExpr({ kind: 'role', value: 'button', name: 'Save' }), 'page.getByRole("button", { name: "Save" })');
  eq(sel.toPlaywrightExpr({ kind: 'label', value: 'Email' }), 'page.getByLabel("Email")');
  eq(sel.toPlaywrightExpr({ kind: 'css', value: '.x' }), 'page.locator(".x")');
});

test('selectors: no recognized key throws', () => {
  throws(() => sel.describe({ foo: 'bar' }, {}));
});

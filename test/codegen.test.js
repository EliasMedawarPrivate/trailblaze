'use strict';

const configMod = require('../src/core/config');
const specMod = require('../src/core/spec');
const resolver = require('../src/core/resolver');
const codegen = require('../src/runner/codegen');
const replay = require('../src/runner/replay');
const { VariableScope } = require('../src/core/variables');

function genFor(id) {
  const ctx = configMod.load(configMod.findRoot(require('path').join(__dirname, '..', 'examples')));
  const instr = specMod.loadInstructions(ctx, id);
  const translator = replay.buildTranslator(ctx);
  const scope = new VariableScope({ seed: 1, statics: ctx.statics });
  const loader = resolver.makeLoader(ctx);
  const chain = resolver.resolveChain(id, (rid) => (rid === id ? instr : loader(rid)));
  return codegen.generate(ctx, instr, { loader, translator, variables: scope, chain });
}

test('codegen: emits expected Playwright locator calls', () => {
  const code = genFor('login');
  ok(code.includes(`import { test, expect, chromium, Browser, BrowserContext, Page } from '@playwright/test';`));
  ok(code.includes(`process.env.LIGHTPANDA_CDP_ENDPOINT || "ws://127.0.0.1:9222"`));
  ok(code.includes('chromium.connectOverCDP({ endpointURL: LIGHTPANDA_CDP_ENDPOINT })'));
  ok(code.includes('test("Login", async () => {'));
  ok(code.includes('page.goto(BASE_URL + "/login")'));
  ok(code.includes('page.getByTestId("email").fill("admin@example.com")'));
  ok(code.includes('page.getByTestId("dashboard")'));
});

test('codegen: inlines dependencies as helper functions', () => {
  const code = genFor('create_customer');
  ok(code.includes('async function login(page: Page)'));
  ok(code.includes('await login(page);'));
  ok(code.includes('page.getByTestId("company-name").fill('));
});

test('codegen: output is syntactically valid JS (TS annotations stripped)', () => {
  const code = genFor('create_customer');
  const js = code
    .split('\n')
    .filter((l) => !l.startsWith('import '))
    .join('\n')
    .replace(/: (?:Page|Browser|BrowserContext)/g, '');
  // new Function compiles (parses) the body; throws SyntaxError if invalid.
  // test/expect are provided as params so references resolve at parse time.
  // eslint-disable-next-line no-new-func
  new Function('test', 'expect', `return (async () => {\n${js}\n});`);
  ok(true);
});

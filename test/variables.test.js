'use strict';

const { VariableScope } = require('../src/core/variables');

test('variables: random is seed-deterministic and stable within a run', () => {
  const a = new VariableScope({ seed: 7 });
  const b = new VariableScope({ seed: 7 });
  eq(a.resolve('{{random.companyName}}'), b.resolve('{{random.companyName}}'));
  const c = a.resolve('{{random.companyName}}');
  eq(c, a.resolve('{{random.companyName}}')); // stable within the same scope
});

test('variables: different seeds differ', () => {
  const a = new VariableScope({ seed: 1 });
  const b = new VariableScope({ seed: 2 });
  ok(a.resolve('{{random.email}}') !== b.resolve('{{random.email}}'));
});

test('variables: static, env, data, and step captures resolve', () => {
  const s = new VariableScope({ seed: 1, statics: { adminEmail: 'a@b.com' }, env: { TOK: 'xyz' } });
  s.setData({ companyName: '{{random.companyName}}' });
  eq(s.resolve('{{static.adminEmail}}'), 'a@b.com');
  eq(s.resolve('{{env.TOK}}'), 'xyz');
  ok(typeof s.resolve('{{companyName}}') === 'string');
  s.capture('save', 'customerId', 'c_1');
  eq(s.resolve('{{steps.save.customerId}}'), 'c_1');
});

test('variables: whole-string token preserves type; interpolation stringifies', () => {
  const s = new VariableScope({ seed: 1 });
  s.setVar('n', 42);
  eq(s.resolve('{{vars.n}}'), 42);
  eq(s.resolve('count={{vars.n}}'), 'count=42');
});

test('variables: unknown token is left as-is', () => {
  const s = new VariableScope({ seed: 1 });
  eq(s.resolve('{{nope.x}}'), '{{nope.x}}');
});

test('variables: ai.* tokens pass through untouched (replay-safe)', () => {
  const s = new VariableScope({ seed: 1 });
  eq(s.resolve('{{ai.address}}'), '{{ai.address}}');
});

test('variables: resolves nested objects/arrays', () => {
  const s = new VariableScope({ seed: 1, statics: { x: 'X' } });
  eq(s.resolve({ a: '{{static.x}}', b: ['{{static.x}}', 1] }), { a: 'X', b: ['X', 1] });
});

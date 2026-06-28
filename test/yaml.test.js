'use strict';

const yaml = require('../src/util/yaml');

test('yaml: parses block maps, sequences, flow, scalars', () => {
  const v = yaml.parse(`
id: x
n: 3
flag: true
nothing: null
list:
  - a
  - b
nested:
  a:
    b: deep
flow: { k: 1, s: { d: e } }
arr: [1, 2, 3]
`);
  eq(v.id, 'x');
  eq(v.n, 3);
  eq(v.flag, true);
  eq(v.nothing, null);
  eq(v.list, ['a', 'b']);
  eq(v.nested.a.b, 'deep');
  eq(v.flow, { k: 1, s: { d: e() } });
  eq(v.arr, [1, 2, 3]);
});

function e() {
  return 'e';
}

test('yaml: sequence of mappings with continuation lines', () => {
  const v = yaml.parse(`
steps:
  - id: open
    action: { goto: /x }
  - id: save
    action: { click: { testId: save } }
    screenshot: after
`);
  eq(v.steps.length, 2);
  eq(v.steps[0], { id: 'open', action: { goto: '/x' } });
  eq(v.steps[1], { id: 'save', action: { click: { testId: 'save' } }, screenshot: 'after' });
});

test('yaml: keeps template placeholders and quoted strings', () => {
  const v = yaml.parse('value: "{{companyName}}"\nurl: "http://localhost:3000"');
  eq(v.value, '{{companyName}}');
  eq(v.url, 'http://localhost:3000');
});

test('yaml: comments are stripped (not inside quotes)', () => {
  const v = yaml.parse('a: 1 # trailing\n# full line\nb: "x # not a comment"');
  eq(v.a, 1);
  eq(v.b, 'x # not a comment');
});

test('yaml: roundtrip is stable', () => {
  const obj = {
    id: 'create_customer',
    requires: ['login'],
    data: { companyName: '{{random.companyName}}' },
    steps: [{ id: 'open', action: { goto: '/customers' } }],
    expected: [{ visible: { text: '{{companyName}}' } }],
  };
  const out = yaml.stringify(obj);
  eq(yaml.parse(out), obj);
});

'use strict';

const { resolveChain } = require('../src/core/resolver');

test('resolver: orders dependencies first, deduped', () => {
  const g = {
    a: { requires: ['b', 'c'] },
    b: { requires: ['d'] },
    c: { requires: ['d'] },
    d: { requires: [] },
  };
  const chain = resolveChain('a', (id) => g[id]);
  // d must come before b and c; a (root) excluded; d appears once
  eq(chain.filter((x) => x === 'd').length, 1);
  ok(chain.indexOf('d') < chain.indexOf('b'));
  ok(chain.indexOf('d') < chain.indexOf('c'));
  ok(!chain.includes('a'));
});

test('resolver: detects cycles', () => {
  const g = { x: { requires: ['y'] }, y: { requires: ['x'] } };
  throws(() => resolveChain('x', (id) => g[id]), /circular/);
});

test('resolver: no requires -> empty chain', () => {
  eq(resolveChain('solo', () => ({ requires: [] })), []);
});

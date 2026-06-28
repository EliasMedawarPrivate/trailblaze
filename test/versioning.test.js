'use strict';

const versioning = require('../src/core/versioning');
const { buildCandidate } = require('../src/runner/heal');

test('versioning: healed file naming', () => {
  eq(versioning.healedName('create_customer', 2), 'create_customer.v2.healed.yaml');
  eq(versioning.parseHealed('create_customer.v3.healed.yaml', 'create_customer'), 3);
  eq(versioning.parseHealed('other.v3.healed.yaml', 'create_customer'), null);
});

test('versioning: diff detects a changed selector field', () => {
  const oldDoc = { steps: [{ id: 'save', action: { click: { testId: 'save' } } }] };
  const newDoc = { steps: [{ id: 'save', action: { click: { testId: 'save-customer' } } }] };
  const changes = versioning.diffInstructions(oldDoc, newDoc);
  eq(changes.length, 1);
  eq(changes[0].stepId, 'save');
  ok(changes[0].field.includes('testId'));
  eq(changes[0].from, 'save');
  eq(changes[0].to, 'save-customer');
});

test('heal: buildCandidate replaces only the failed action and never touches expected', () => {
  const current = {
    id: 'create_customer',
    name: 'Create Customer',
    requires: ['login'],
    data: {},
    steps: [
      { id: 'open', action: { goto: '/customers' } },
      { id: 'save', action: { click: { testId: 'save' } } },
    ],
    expected: [{ visible: { text: '{{companyName}}' } }],
  };
  const cand = buildCandidate(current, 'save', {
    newAction: { click: { testId: 'save-customer' } },
    addWaitBefore: { waitFor: { testId: 'save-customer', state: 'visible' } },
  });
  // expected is identical (assertions are immutable)
  eq(cand.expected, current.expected);
  // open step unchanged
  eq(cand.steps.find((s) => s.id === 'open').action, { goto: '/customers' });
  // a wait was inserted before save, and save's action repaired
  const ids = cand.steps.map((s) => s.id);
  ok(ids.includes('save_wait'));
  ok(ids.indexOf('save_wait') < ids.indexOf('save'));
  eq(cand.steps.find((s) => s.id === 'save').action, { click: { testId: 'save-customer' } });
});

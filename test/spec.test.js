'use strict';

const specMod = require('../src/core/spec');

test('spec: validates a good spec (free-text steps allowed)', () => {
  const { spec, errors } = specMod.validate(
    { id: 'login', steps: ['Open page', 'Click sign in'], expected: [{ visible: { testId: 'dash' } }] },
    { mode: 'spec' }
  );
  eq(errors, []);
  eq(spec.name, 'login');
  eq(spec.steps[0].freeText, true);
});

test('spec: rejects bad id and missing steps', () => {
  const { errors } = specMod.validate({ id: 'Bad Id' }, { mode: 'spec' });
  ok(errors.some((e) => /snake_case/.test(e)));
  ok(errors.some((e) => /steps/.test(e)));
});

test('spec: instructions mode requires structured steps with one verb', () => {
  const bad = specMod.validate({ id: 'x', steps: ['just text'] }, { mode: 'instructions' });
  ok(bad.errors.some((e) => /must be structured/.test(e)));

  const twoVerbs = specMod.validate(
    { id: 'x', steps: [{ id: 's', action: { click: {}, fill: {} } }] },
    { mode: 'instructions' }
  );
  ok(twoVerbs.errors.some((e) => /exactly one verb/.test(e)));
});

test('spec: unknown assertion key is flagged', () => {
  const { errors } = specMod.validate(
    { id: 'x', steps: [{ id: 's', action: { goto: '/' } }], expected: [{ bogus: {} }] },
    { mode: 'instructions' }
  );
  ok(errors.some((e) => /no known assertion/.test(e)));
});

import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeProfile, greeting, ACCENTS, PROFILE_DEFAULTS } from '../src/profile.js';

test('profiles are normalized and capped', () => {
  assert.deepEqual(normalizeProfile(null), { ...PROFILE_DEFAULTS });
  assert.deepEqual(normalizeProfile({ name: '  Madhan  ', accent: 'green', done: 1 }), {
    name: 'Madhan',
    accent: 'green',
    done: true
  });
  assert.equal(normalizeProfile({ name: 'x'.repeat(40) }).name.length, 24);
  assert.equal(normalizeProfile({ accent: 'neon' }).accent, 'blue', 'unknown accents fall back');
  assert.equal(normalizeProfile({ done: 'true' }).done, true);
  assert.equal(normalizeProfile({ done: 'no' }).done, false);
});

test('every accent has a key, label and swatch', () => {
  for (const accent of ACCENTS) {
    assert.ok(accent.key && accent.label && /^#/.test(accent.swatch));
  }
});

test('greeting uses the name when there is one', () => {
  assert.equal(greeting('Madhan'), 'Hi, Madhan');
  assert.equal(greeting('  '), 'Hi there');
});

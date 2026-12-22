import test from 'node:test';
import assert from 'node:assert/strict';

import { TOUR_STEPS, clampStep, tourStep } from '../src/ui/tour.js';

test('every tour step has a title, text and a data target', () => {
  assert.ok(TOUR_STEPS.length >= 8);
  assert.equal(new Set(TOUR_STEPS.map((step) => step.title)).size, TOUR_STEPS.length);

  for (const step of TOUR_STEPS) {
    assert.ok(step.title);
    assert.ok(step.text);
    assert.match(step.target, /^\[data-/);
    if (step.tab) assert.match(step.tab, /^[a-z]+$/);
  }
});

test('tour indexes clamp and carry their position', () => {
  assert.equal(clampStep(-5), 0);
  assert.equal(clampStep(999), TOUR_STEPS.length - 1);
  assert.equal(clampStep('2'), 2);

  assert.equal(tourStep(null), null);
  assert.equal(tourStep(undefined), null);

  const first = tourStep(0);
  assert.equal(first.title, TOUR_STEPS[0].title);
  assert.equal(first.index, 0);
  assert.equal(first.total, TOUR_STEPS.length);

  assert.equal(tourStep(999).index, TOUR_STEPS.length - 1);
});

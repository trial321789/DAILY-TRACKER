import test from 'node:test';
import assert from 'node:assert/strict';

import { TOUR_STEPS, clampStep, tourStep, spotlightRect } from '../src/ui/tour.js';

test('every tour step has a title, text and a data target', () => {
  assert.ok(TOUR_STEPS.length >= 8);
  assert.equal(new Set(TOUR_STEPS.map((step) => step.title)).size, TOUR_STEPS.length);

  for (const step of TOUR_STEPS) {
    assert.ok(step.title);
    assert.ok(step.text);
    assert.match(step.target, /^\[data-/);
    if (step.tab) assert.match(step.tab, /^[a-z]+$/);
    if (step.page) assert.match(step.page, /^[a-z/]+$/);
  }

  // One step opens a page so the tour can show it, not just talk about it.
  assert.ok(TOUR_STEPS.some((step) => step.page));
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

test('the spotlight is padded and clamped to the viewport', () => {
  const rect = { left: 100, top: 200, right: 200, bottom: 260 };

  assert.deepEqual(
    spotlightRect(rect, 8, { width: 400, height: 800 }),
    { left: 92, top: 192, width: 116, height: 76 }
  );

  // Near the edges the box never leaves the screen.
  assert.deepEqual(
    spotlightRect({ left: 2, top: 2, right: 30, bottom: 30 }, 8, { width: 400, height: 800 }),
    { left: 0, top: 0, width: 38, height: 38 }
  );
  assert.deepEqual(
    spotlightRect({ left: 380, top: 780, right: 400, bottom: 800 }, 8, { width: 400, height: 800 }),
    { left: 372, top: 772, width: 28, height: 28 }
  );
});

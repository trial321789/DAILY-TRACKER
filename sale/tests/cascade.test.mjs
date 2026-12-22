import test from 'node:test';
import assert from 'node:assert/strict';

import { cascadeAfter } from '../src/domain/cascade.js';

test('later events are pushed past the anchor instead of overlapping', () => {
  const shifts = cascadeAfter(
    [
      { id: 'a', start: 540, end: 600 },   // 9:00 - 10:00
      { id: 'b', start: 570, end: 630 },   // 9:30 - 10:30 overlaps
      { id: 'c', start: 700, end: 760 }    // 11:40 - 12:40 has room
    ],
    'a'
  );

  assert.equal(shifts.get('b'), 30, 'b moves to 10:00');
  assert.equal(shifts.has('c'), false);
});

test('the cascade follows through: one push moves the whole chain', () => {
  const shifts = cascadeAfter(
    [
      { id: 'a', start: 540, end: 600 },
      { id: 'b', start: 590, end: 650 },
      { id: 'c', start: 620, end: 680 }
    ],
    'a'
  );

  assert.equal(shifts.get('b'), 10);
  assert.equal(shifts.get('c'), 40, 'c starts after the shifted b');
});

test('events before the anchor are untouched, and unknown anchors do nothing', () => {
  const items = [
    { id: 'before', start: 480, end: 540 },
    { id: 'a', start: 540, end: 600 },
    { id: 'b', start: 560, end: 620 }
  ];

  const shifts = cascadeAfter(items, 'a');
  assert.equal(shifts.has('before'), false);
  assert.equal(shifts.get('b'), 40);

  assert.equal(cascadeAfter(items, 'missing').size, 0);
});

test('a minimum gap can be left between events', () => {
  const shifts = cascadeAfter(
    [
      { id: 'a', start: 540, end: 600 },
      { id: 'b', start: 600, end: 660 }
    ],
    'a',
    5
  );

  assert.equal(shifts.get('b'), 5);
});

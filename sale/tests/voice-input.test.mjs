import test from 'node:test';
import assert from 'node:assert/strict';

import { parseVoiceReminder, describeVoiceReminder } from '../src/domain/voice-input.js';

// Local time on purpose: the parser works in device time.
const NOW = new Date(2026, 11, 13, 10, 0, 0); // 13 Dec 2026, 10:00

test('English: time and title are extracted', () => {
  const parsed = parseVoiceReminder('remind me to go to market at 6 pm', NOW);
  assert.ok(parsed);
  assert.equal(parsed.title, 'go to market');
  assert.equal(parsed.date, '2026-12-13');
  assert.equal(parsed.time, '18:00');
});

test('English: tomorrow and am/pm', () => {
  const parsed = parseVoiceReminder('meeting tomorrow 10am', NOW);
  assert.ok(parsed);
  assert.equal(parsed.date, '2026-12-14');
  assert.equal(parsed.time, '10:00');
  assert.equal(parsed.title, 'meeting');
});

test('a passed time rolls to tomorrow', () => {
  const evening = new Date(2026, 11, 13, 20, 0, 0);
  const parsed = parseVoiceReminder('call mom at 6', evening);
  assert.ok(parsed);
  assert.equal(parsed.date, '2026-12-14');
  assert.equal(parsed.time, '18:00');
});

test('Tanglish: "6 maniku market poganum nyabaga paduthu"', () => {
  const parsed = parseVoiceReminder('6 maniku market poganum nyabaga paduthu', NOW);
  assert.ok(parsed);
  assert.equal(parsed.time, '18:00');
  assert.equal(parsed.date, '2026-12-13');
  assert.match(parsed.title, /market poganum/);
});

test('Tanglish: tomorrow and evening', () => {
  const parsed = parseVoiceReminder('naalai maalai 7 maniku shop poganum', NOW);
  assert.ok(parsed);
  assert.equal(parsed.date, '2026-12-14');
  assert.equal(parsed.time, '19:00');
});

test('Tamil script: date, morning and o clock', () => {
  const parsed = parseVoiceReminder(
    'நாளை காலை 9 மணிக்கு மருத்துவர் பார்க்கணும் ஞாபகப்படுத்து',
    NOW
  );
  assert.ok(parsed);
  assert.equal(parsed.date, '2026-12-14');
  assert.equal(parsed.time, '09:00');
  assert.match(parsed.title, /மருத்துவர்/);
});

test('explicit dates and relative minutes', () => {
  const dated = parseVoiceReminder('20 Dec 6:30 pm dentist', NOW);
  assert.ok(dated);
  assert.equal(dated.date, '2026-12-20');
  assert.equal(dated.time, '18:30');

  const relative = parseVoiceReminder('remind me in 30 minutes to stretch', NOW);
  assert.ok(relative);
  assert.equal(relative.time, '10:30');
});

test('no time means no reminder', () => {
  assert.equal(parseVoiceReminder('buy milk', NOW), null);
  assert.equal(parseVoiceReminder('', NOW), null);
});

test('describeVoiceReminder reads naturally', () => {
  const parsed = parseVoiceReminder('go to market at 6 pm', NOW);
  assert.equal(describeVoiceReminder(parsed, NOW), 'today 6:00 PM');
});

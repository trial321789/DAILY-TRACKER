import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MONTH_NAMES,
  monthIndex,
  civil,
  isValidCivil,
  toISO,
  toDMY,
  parseISO,
  parseDMY,
  isoToDMY,
  dmyToISO,
  normalizeDMY,
  todayCivil,
  todayISO,
  todayDMY,
  addDays,
  diffDays,
  dayOfWeek,
  legacyWeekNumber,
  isLegacyWeekA,
  isoWeekNumber,
  compareCivil,
  isSameCivil,
  parseClock,
  parseTimeRange,
  parseDotTime,
  formatDotTime,
  minutesToHHMM,
  hhmmToMinutes,
  formatTime12,
  isDMY,
  isISO
} from '../src/core/datetime.js';

test('month names and indexes', () => {
  assert.equal(MONTH_NAMES.length, 12);
  assert.equal(monthIndex('Jan'), 0);
  assert.equal(monthIndex('oct'), 9);
  assert.equal(monthIndex('DEC'), 11);
  assert.equal(monthIndex('nope'), -1);
});

test('civil date validation handles leap years', () => {
  assert.equal(isValidCivil({ y: 2024, m0: 1, d: 29 }), true);
  assert.equal(isValidCivil({ y: 2026, m0: 1, d: 29 }), false);
  assert.equal(isValidCivil({ y: 2026, m0: 1, d: 30 }), false);
  assert.equal(isValidCivil({ y: 2026, m0: 12, d: 1 }), false);
  assert.equal(isValidCivil({ y: 2026, m0: 0, d: 0 }), false);
  assert.throws(() => civil(2026, 1, 30), RangeError);
});

test('ISO and DMY conversions', () => {
  const c = civil(2026, 9, 1);
  assert.equal(toISO(c), '2026-10-01');
  assert.equal(toDMY(c), '01-Oct-2026');
  assert.deepEqual(parseISO('2026-10-01'), c);
  assert.deepEqual(parseISO('2026-10-01T20:15:00.000Z'), c);
  assert.equal(isoToDMY('2026-10-01T20:15:00.000Z'), '01-Oct-2026');
  assert.equal(dmyToISO('1-Oct-2026'), '2026-10-01');
  assert.equal(dmyToISO('1-Oct-26'), '2026-10-01');
  assert.equal(normalizeDMY('2026-10-01'), '01-Oct-2026');
});

test('parseDMY rejects ambiguous or invalid values', () => {
  assert.equal(parseDMY(''), null);
  assert.equal(parseDMY(null), null);
  assert.equal(parseDMY('10/12/2026'), null);
  assert.equal(parseDMY('31-Feb-2026'), null);
  assert.equal(parseDMY('2026-13-01'), null);
  assert.equal(parseDMY('not a date'), null);
});

test('parseDMY accepts a real Date and a civil object', () => {
  const d = new Date(2026, 11, 10, 15, 30, 0);
  assert.deepEqual(parseDMY(d), { y: 2026, m0: 11, d: 10 });
  assert.deepEqual(parseDMY({ y: 2026, m0: 11, d: 10 }), { y: 2026, m0: 11, d: 10 });
});

test('todayCivil resolves the date in the requested timezone', () => {
  const instant = new Date('2026-12-10T20:00:00.000Z');
  assert.deepEqual(todayCivil('Asia/Kolkata', instant), { y: 2026, m0: 11, d: 11 });
  assert.deepEqual(todayCivil('UTC', instant), { y: 2026, m0: 11, d: 10 });
  assert.deepEqual(
    todayCivil('America/New_York', new Date('2026-12-10T02:00:00.000Z')),
    { y: 2026, m0: 11, d: 9 }
  );
  assert.equal(todayISO('Asia/Kolkata', instant), '2026-12-11');
  assert.equal(todayDMY('Asia/Kolkata', instant), '11-Dec-2026');
});

test('addDays and diffDays cross month and year boundaries', () => {
  assert.deepEqual(addDays(civil(2026, 11, 31), 1), { y: 2027, m0: 0, d: 1 });
  assert.deepEqual(addDays(civil(2026, 0, 1), -1), { y: 2025, m0: 11, d: 31 });
  assert.deepEqual(addDays(civil(2024, 1, 28), 1), { y: 2024, m0: 1, d: 29 });
  assert.equal(diffDays(civil(2025, 11, 31), civil(2026, 0, 1)), 1);
  assert.equal(diffDays(civil(2026, 0, 1), civil(2025, 11, 31)), -1);
});

test('dayOfWeek is correct for known dates', () => {
  assert.equal(dayOfWeek(civil(2026, 11, 10)), 4); // Thursday
  assert.equal(dayOfWeek(civil(2026, 0, 1)), 4);  // Thursday
  assert.equal(dayOfWeek(civil(2026, 0, 4)), 0);  // Sunday
});

test('legacy week number matches the existing app behaviour', () => {
  // These values reproduce Code.js getWeekNumberForDate() exactly.
  assert.equal(legacyWeekNumber(civil(2026, 0, 1)), 1);
  assert.equal(legacyWeekNumber(civil(2026, 0, 3)), 1);
  assert.equal(legacyWeekNumber(civil(2026, 0, 4)), 2);
  assert.equal(legacyWeekNumber(civil(2026, 0, 10)), 2);
  assert.equal(legacyWeekNumber(civil(2026, 0, 11)), 3);
  assert.equal(legacyWeekNumber(civil(2025, 11, 31)), 53);
  assert.equal(isLegacyWeekA(civil(2026, 0, 6)), true); // week 2
  assert.equal(isLegacyWeekA(civil(2026, 0, 1)), false); // week 1
});

test('ISO week number is standard', () => {
  assert.equal(isoWeekNumber(civil(2026, 0, 1)), 1);
  assert.equal(isoWeekNumber(civil(2026, 11, 31)), 53);
  assert.equal(isoWeekNumber(civil(2026, 11, 10)), 50);
  assert.equal(isoWeekNumber(civil(2025, 11, 29)), 1); // Monday of ISO week 1/2026
});

test('comparison helpers', () => {
  assert.equal(compareCivil(civil(2026, 0, 1), civil(2026, 0, 2)), -1);
  assert.equal(compareCivil(civil(2026, 0, 2), civil(2026, 0, 1)), 1);
  assert.equal(compareCivil(civil(2026, 0, 1), civil(2026, 0, 1)), 0);
  assert.equal(isSameCivil(civil(2026, 0, 1), civil(2026, 0, 1)), true);
  assert.equal(isSameCivil(civil(2026, 0, 1), civil(2026, 0, 2)), false);
});

test('parseClock handles 12-hour and 24-hour inputs', () => {
  assert.deepEqual(parseClock('12:00 AM'), { h: 0, m: 0 });
  assert.deepEqual(parseClock('12:00 PM'), { h: 12, m: 0 });
  assert.deepEqual(parseClock('5.30 PM'), { h: 17, m: 30 });
  assert.deepEqual(parseClock('5:30 pm'), { h: 17, m: 30 });
  assert.deepEqual(parseClock('23:59'), { h: 23, m: 59 });
  assert.deepEqual(parseClock('9'), { h: 9, m: 0 });
  assert.deepEqual(parseClock('0:30'), { h: 0, m: 30 });
  assert.equal(parseClock('25:00'), null);
  assert.equal(parseClock('13:00 PM'), null);
  assert.equal(parseClock('nope'), null);
});

test('parseTimeRange handles the separators used by the app', () => {
  assert.deepEqual(parseTimeRange('05:30 – 06:15'), {
    start: { h: 5, m: 30 },
    end: { h: 6, m: 15 }
  });
  assert.deepEqual(parseTimeRange('5.30 AM - 6.15 AM'), {
    start: { h: 5, m: 30 },
    end: { h: 6, m: 15 }
  });
  assert.deepEqual(parseTimeRange('22:00-23:30'), {
    start: { h: 22, m: 0 },
    end: { h: 23, m: 30 }
  });
  assert.equal(parseTimeRange(''), null);
  assert.equal(parseTimeRange('05:30'), null);
});

test('dot-time parsing and formatting', () => {
  assert.deepEqual(parseDotTime('09.15'), { h: 9, m: 15 });
  assert.deepEqual(parseDotTime('9.5'), { h: 9, m: 5 });
  assert.deepEqual(parseDotTime('06:30'), { h: 6, m: 30 });
  assert.deepEqual(parseDotTime(0.375), { h: 9, m: 0 }); // Sheets fraction
  assert.deepEqual(parseDotTime(0.5), { h: 12, m: 0 });
  assert.equal(parseDotTime('24.00'), null);
  assert.equal(parseDotTime('09.75'), null);

  assert.equal(formatDotTime(9, 5), '09.05');
  assert.equal(formatDotTime({ h: 23, m: 59 }), '23.59');
  assert.equal(formatDotTime(24, 0), '');
});

test('minute conversion helpers', () => {
  assert.equal(minutesToHHMM(390), '06:30');
  assert.equal(minutesToHHMM(0), '00:00');
  assert.equal(minutesToHHMM(1439), '23:59');
  assert.equal(minutesToHHMM(1440), null);
  assert.equal(minutesToHHMM(-1), null);

  assert.equal(hhmmToMinutes('06:30'), 390);
  assert.equal(hhmmToMinutes('6.30'), 390);
  assert.equal(hhmmToMinutes('23.59'), 1439);
  assert.equal(hhmmToMinutes('nope'), null);
});

test('12-hour display formatting matches the legacy UI', () => {
  assert.equal(formatTime12(17, 30), '5.30 PM');
  assert.equal(formatTime12(0, 0), '12.00 AM');
  assert.equal(formatTime12(12, 0), '12.00 PM');
  assert.equal(formatTime12(9, 5), '9.05 AM');
});

test('date-shape predicates', () => {
  assert.equal(isDMY('10-Dec-2026'), true);
  assert.equal(isDMY('2026-12-10'), false);
  assert.equal(isISO('2026-12-10'), true);
  assert.equal(isISO('10-Dec-2026'), false);
});

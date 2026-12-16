import test from 'node:test';
import assert from 'node:assert/strict';

import { buildWorkMonthCsv, parseWorkCsv, WORK_CSV_HEADERS } from '../src/domain/work-csv.js';

test('the template has one pre-filled row per day of the month', () => {
  const csv = buildWorkMonthCsv('2027-02');
  const lines = csv.split('\r\n');
  assert.equal(lines[0], WORK_CSV_HEADERS.join(','));
  assert.equal(lines.length, 1 + 28, 'February 2027 has 28 days');
  assert.match(lines[1], /^2027-02-01,MON,/);
  assert.match(lines[28], /^2027-02-28,SUN,/);

  assert.equal(buildWorkMonthCsv('not-a-month'), '');
});

test('a filled plan round-trips through CSV', () => {
  const csv = buildWorkMonthCsv('2027-01')
    .replace('2027-01-05,TUE,,,,,,', '2027-01-05,TUE,Office work,2,Office work,2,extra,note one')
    .replace('2027-01-06,WED,,,,,,', '2027-01-06,WED,"Report, with comma",1,,,, "quoted"');

  const rows = parseWorkCsv(csv);
  assert.equal(rows.length, 2);

  assert.deepEqual(rows[0], {
    date: '2027-01-05',
    planned_report: 'Office work',
    planned_occurrence: '2',
    actual_report: 'Office work',
    actual_occurrence: '2',
    additional_report: 'extra',
    notes: 'note one'
  });

  assert.equal(rows[1].planned_report, 'Report, with comma');
  assert.equal(rows[1].notes, 'quoted');
});

test('empty rows and bad dates are ignored', () => {
  const csv = [
    WORK_CSV_HEADERS.join(','),
    '2027-01-02,SAT,,,,,,',
    'not-a-date,MON,Office,,,,,',
    '2027-01-03,SUN,Office,,,,,'
  ].join('\n');

  const rows = parseWorkCsv(csv);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].date, '2027-01-03');
  assert.equal(rows[0].planned_report, 'Office');
});

test('a file without a Date column imports nothing', () => {
  assert.deepEqual(parseWorkCsv('Foo,Bar\n1,2'), []);
  assert.deepEqual(parseWorkCsv(''), []);
});

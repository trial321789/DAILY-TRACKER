import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildWorkReportCsv,
  buildWorkReportPdf,
  pdfFromLines
} from '../src/domain/work-report.js';

const DAYS = [
  { date: '2026-12-01', day_name: 'MON', planned: 'Office', actual: 'Office ×2', additional_report: 'extra', notes: 'first', status: 'reported' },
  { date: '2026-12-02', day_name: 'TUE', planned: 'Home, "quoted"', actual: '', additional_report: '', notes: '', status: 'pending' }
];

test('the CSV report has a header and one row per day', () => {
  const csv = buildWorkReportCsv('2026-12', DAYS);
  const lines = csv.split('\r\n');
  assert.match(csv, /Work report,2026-12/);
  assert.ok(lines.includes('Date,Day,Planned,Planned Occ,Actual,Actual Occ,Additional,Notes,Status'));
  assert.ok(lines.some((line) => line.startsWith('2026-12-01,MON,Office,,Office,2,extra,first,reported')));
  assert.ok(csv.includes('"Home, ""quoted"""'), 'commas and quotes are escaped');
  assert.ok(!csv.includes('×'), 'the corrupting character is gone');
});

test('the PDF is a valid minimal document', () => {
  const pdf = buildWorkReportPdf('2026-12', DAYS);
  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.ok(pdf.endsWith('%%EOF'));
  assert.match(pdf, /WORK REPORT {2}2026-12/);
  assert.match(pdf, /Office/);
});

test('the xref offsets point at the objects', () => {
  const pdf = pdfFromLines(['hello']);
  const xref = pdf.indexOf('\nxref\n');
  const entries = pdf
    .slice(xref)
    .split('\n')
    .filter((line) => /^\d{10} \d{5} n $/.test(line));

  assert.ok(entries.length >= 4);
  entries.forEach((entry, index) => {
    const offset = Number(entry.slice(0, 10));
    assert.equal(pdf.slice(offset, offset + 2), `${index + 1} `, `object ${index + 1} at its offset`);
  });
});

/**
 * Work report export.
 * ═══════════════════════════════════════════════════════════════════
 * The Month tab can download a report as Excel (CSV) or PDF. The PDF
 * is generated here with the simplest valid structure: one Courier
 * font, A4 pages of plain text tables. Everything is ASCII after
 * escaping, so string length == byte length and the xref offsets are
 * exact.
 *
 * Pure and tested (no DOM, no files).
 */

const REPORT_HEADERS = ['Date', 'Day', 'Planned', 'Actual', 'Additional', 'Notes', 'Status'];

function csvCell(value) {
  const text = String(value == null ? '' : value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function rowOf(day) {
  return [
    day.date,
    day.day_name || '',
    day.planned || '',
    day.actual || '',
    day.additional_report || '',
    day.notes || '',
    day.status || ''
  ];
}

/** Excel-friendly report of one month. */
export function buildWorkReportCsv(month, days) {
  const lines = [
    ['Work report', month],
    [],
    REPORT_HEADERS,
    ...(days || []).map(rowOf)
  ];
  return lines.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

function pad(text, width) {
  const value = String(text == null ? '' : text).replace(/[\r\n]+/g, ' ');
  if (value.length >= width) return `${value.slice(0, width - 1)} `;
  return value + ' '.repeat(width - value.length);
}

function reportLines(month, days) {
  const lines = [`WORK REPORT  ${month}`, ''];

  lines.push(
    pad('Date', 12) + pad('Day', 5) + pad('Planned', 22) + pad('Actual', 22) +
    pad('Additional', 13) + pad('Notes', 17) + 'Status'
  );
  lines.push('-'.repeat(96));

  for (const day of days || []) {
    lines.push(
      pad(day.date, 12) + pad(day.day_name, 5) + pad(day.planned, 22) +
      pad(day.actual, 22) + pad(day.additional_report, 13) +
      pad(day.notes, 17) + pad(day.status, 10)
    );
  }
  return lines;
}

function escapePdf(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7e]/g, '?');
}

/** Minimal text-only PDF: lines in, PDF document out. */
export function pdfFromLines(lines) {
  const perPage = 72;
  const pages = [];
  for (let index = 0; index < lines.length; index += perPage) {
    pages.push(lines.slice(index, index + perPage));
  }
  if (!pages.length) pages.push(['']);

  const objects = [];
  const pageIds = pages.map((_, index) => 4 + index * 2);

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>';

  pages.forEach((pageLines, index) => {
    const pageId = 4 + index * 2;
    const contentId = pageId + 1;

    objects[pageId - 1] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`;

    const stream = [
      'BT',
      '/F1 7 Tf',
      '10 TL',
      '36 806 Td',
      ...pageLines.map((line) => `(${escapePdf(line)}) Tj T*`),
      'ET'
    ].join('\n');

    objects[contentId - 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, index) => {
    offsets[index] = pdf.length;
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return pdf;
}

/** PDF report of one month. */
export function buildWorkReportPdf(month, days) {
  return pdfFromLines(reportLines(month, days));
}

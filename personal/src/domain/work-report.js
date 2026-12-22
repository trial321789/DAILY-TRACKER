/**
 * Work report export.
 * ═══════════════════════════════════════════════════════════════════
 * The Month tab can download a report as Excel (CSV) or PDF.
 *
 *   - Occurrences are their own columns, never appended to the report
 *     text: the legacy "×" (a non-ASCII character) corrupted both
 *     Excel and the PDF.
 *   - The PDF draws a real bordered table (grid lines per row), not
 *     plain text lines.
 *
 * Everything is ASCII after escaping, so string length == byte length
 * and the xref offsets are exact. Pure and tested (no DOM, no files).
 */

const REPORT_HEADERS = [
  'Date', 'Day', 'Planned', 'Planned Occ',
  'Actual', 'Actual Occ', 'Additional', 'Notes', 'Status'
];

function csvCell(value) {
  const text = String(value == null ? '' : value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** "Office ×2" -> { text: "Office", occurrence: "2" } */
function splitOccurrence(value) {
  const text = String(value == null ? '' : value);
  const index = text.lastIndexOf('×');
  if (index < 0) return { text, occurrence: '' };
  return { text: text.slice(0, index).trim(), occurrence: text.slice(index + 1).trim() };
}

function rowOf(day) {
  const planned = splitOccurrence(day.planned_report ?? day.planned);
  const actual = splitOccurrence(day.actual_report ?? day.actual);
  return [
    day.date,
    day.day_name || '',
    planned.text,
    day.planned_occurrence || planned.occurrence,
    actual.text,
    day.actual_occurrence || actual.occurrence,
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

function escapePdf(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7e]/g, '?');
}

/** Assemble page content streams into a minimal valid PDF. */
function assemblePdf(pageStreams) {
  const objects = [];
  const pageIds = pageStreams.map((_, index) => 4 + index * 2);

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageStreams.length} >>`;
  objects[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>';

  pageStreams.forEach((stream, index) => {
    const pageId = 4 + index * 2;
    const contentId = pageId + 1;

    objects[pageId - 1] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`;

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

/** Minimal text-only PDF: lines in, PDF document out. */
export function pdfFromLines(lines) {
  const perPage = 72;
  const pages = [];
  for (let index = 0; index < lines.length; index += perPage) {
    pages.push(lines.slice(index, index + perPage));
  }
  if (!pages.length) pages.push(['']);

  return assemblePdf(
    pages.map((pageLines) =>
      [
        'BT',
        '/F1 7 Tf',
        '10 TL',
        '36 806 Td',
        ...pageLines.map((line) => `(${escapePdf(line)}) Tj T*`),
        'ET'
      ].join('\n')
    )
  );
}

/* ── bordered table PDF ──────────────────────────────────────── */

const COLUMNS = [
  { header: 'Date', width: 48 },
  { header: 'Day', width: 26 },
  { header: 'Planned', width: 100 },
  { header: 'P.Occ', width: 36 },
  { header: 'Actual', width: 100 },
  { header: 'A.Occ', width: 36 },
  { header: 'Additional', width: 61 },
  { header: 'Notes', width: 66 },
  { header: 'Status', width: 50 }
];

const MARGIN = 36;
const TOP = 792;
const ROW_HEIGHT = 16;
const HEADER_HEIGHT = 18;
const BOTTOM = 40;

/** Truncate to the characters a Courier cell can hold. */
function fit(value, width, size) {
  const text = String(value == null ? '' : value).replace(/[\r\n]+/g, ' ');
  const max = Math.max(1, Math.floor((width - 6) / (size * 0.6)));
  return text.length > max ? text.slice(0, max) : text;
}

function tableStream(month, rows, withTitle) {
  const commands = [];
  const size = 7;
  let y = TOP;

  if (withTitle) {
    commands.push(`BT /F1 13 Tf ${MARGIN} ${TOP + 16} Td (${escapePdf(`WORK REPORT  ${month}`)}) Tj ET`);
  }

  const verticals = [MARGIN];
  for (const column of COLUMNS) verticals.push(verticals[verticals.length - 1] + column.width);
  const right = verticals[verticals.length - 1];

  commands.push('0.6 w');

  const drawRow = (cells, height) => {
    const top = y;
    const bottom = y - height;

    commands.push(`${MARGIN} ${top} m ${right} ${top} l S`);
    commands.push(`${MARGIN} ${bottom} m ${right} ${bottom} l S`);
    verticals.forEach((x) => commands.push(`${x} ${bottom} m ${x} ${top} l S`));

    cells.forEach((cell, index) => {
      const width = verticals[index + 1] - verticals[index];
      const text = fit(cell, width, size);
      if (text) {
        commands.push(
          `BT /F1 ${size} Tf ${verticals[index] + 3} ${bottom + 5} Td (${escapePdf(text)}) Tj ET`
        );
      }
    });

    y = bottom;
  };

  drawRow(COLUMNS.map((column) => column.header), HEADER_HEIGHT);
  for (const row of rows) drawRow(row, ROW_HEIGHT);

  return commands.join('\n');
}

/** PDF report of one month: a bordered table, repeated header per page. */
export function buildWorkReportPdf(month, days) {
  const rows = (days || []).map(rowOf);
  const perPage = Math.floor((TOP - HEADER_HEIGHT - BOTTOM) / ROW_HEIGHT);

  const pages = [];
  for (let index = 0; index < rows.length; index += perPage) {
    pages.push(rows.slice(index, index + perPage));
  }
  if (!pages.length) pages.push([]);

  return assemblePdf(
    pages.map((pageRows, index) => tableStream(month, pageRows, index === 0))
  );
}

/**
 * LifeOS legacy exporter (Google Apps Script)
 * ═══════════════════════════════════════════════════════════════════
 * HOW TO USE
 * ----------
 *   1. Open the Apps Script project bound to the LifeOS spreadsheet.
 *   2. Create a new file (File → New → Script) named `export`
 *      and paste this entire file. Do NOT push it with clasp; it is a
 *      one-off migration tool, not part of the deployed backend.
 *   3. Run `exportAllData` once. Authorise Drive access when prompted.
 *   4. Open View → Execution log. It prints the Drive file name, size
 *      and URL. Download that JSON file.
 *   5. Run: node tools/migrate.mjs --export <downloaded file>
 *
 * WHAT IT GUARANTEES
 * ------------------
 *   - Every sheet is exported with its header row.
 *   - Date cells become "dd-MMM-yyyy" strings in the script timezone.
 *   - Audit stamps (SavedAt/At/CreatedAt/UpdatedAt/Timestamp) become ISO.
 *   - Time cells become legacy "HH.mm" strings.
 *   - Text dates with a literal leading apostrophe are cleaned.
 *   - Row order is preserved; no filtering happens here, so the importer
 *     sees exactly what the spreadsheet contains.
 */

var SHEET_NAMES_ = [
  'MASTER DATA',
  'MASTER TRACKER',
  'WORK PLAN VS ACTUAL',
  'FOOD_CALORIES_DB',
  'FOOD_LOG',
  'NUTRITION_SUMMARY',
  'HEALTH_HABITS',
  'HEALTH_LOG',
  'EVERYDAY_NOTES',
  'CALENDAR_ITEMS',
  'COUNTDOWNS',
  'AIMS',
  'AIM_ENTRIES',
  'STREAK_LOG',
  'TIME_SKIPS'
];

var AUDIT_HEADERS_ = { SavedAt: 1, At: 1, CreatedAt: 1, UpdatedAt: 1, Timestamp: 1 };
var TIME_HEADERS_ = { Time: 1, FromTime: 1, ToTime: 1 };

/**
 * Main entry point. Returns a summary object and logs the file URL.
 */
function exportAllData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var bundle = buildExportBundle_(ss);
  var json = JSON.stringify(bundle, null, 2);

  var name = 'lifeos-export-' + Utilities.formatDate(
    new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss'
  ) + '.json';

  var file = DriveApp.createFile(name, json, MimeType.PLAIN_TEXT);
  var summary = {
    file: name,
    id: file.getId(),
    url: file.getUrl(),
    bytes: json.length,
    sheets: Object.keys(bundle.sheets).length,
    exportedAt: bundle.meta.exportedAt
  };

  Logger.log('Export written: %s (%s bytes)', name, json.length);
  Logger.log('Download: %s', file.getUrl());
  Logger.log('Sheets: %s', JSON.stringify(bundle.meta.counts));
  return summary;
}

/**
 * Builds the bundle without writing a file. Useful for a quick size check
 * or to inspect one sheet from the editor.
 */
function buildExportBundle_(ss) {
  ss = ss || SpreadsheetApp.getActiveSpreadsheet();
  var tz = Session.getScriptTimeZone();
  var sheets = {};
  var counts = {};

  for (var i = 0; i < SHEET_NAMES_.length; i++) {
    var name = SHEET_NAMES_[i];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      counts[name] = 0;
      continue;
    }

    var values = readSheetValues_(sheet);
    var headers = values.length ? values[0].map(normalizeHeader_) : [];
    var rows = [];

    for (var r = 1; r < values.length; r++) {
      var row = values[r];
      var out = [];
      for (var c = 0; c < headers.length; c++) {
        out.push(cellValue_(row[c], headers[c], tz));
      }
      rows.push(out);
    }

    sheets[name] = { headers: headers, rows: rows };
    counts[name] = rows.length;
  }

  return {
    meta: {
      app: 'lifeos',
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      timeZone: tz,
      spreadsheetId: ss.getId(),
      spreadsheetName: ss.getName(),
      counts: counts
    },
    sheets: sheets
  };
}

/** Read a sheet even when it has no header row yet. */
function readSheetValues_(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow === 0 || lastCol === 0) return [];
  return sheet.getRange(1, 1, lastRow, lastCol).getValues();
}

function normalizeHeader_(value) {
  return String(value === null || value === undefined ? '' : value).trim();
}

/**
 * Convert one cell to a JSON-safe value with a stable text encoding.
 * Numbers stay numbers (the importer treats serial numbers as dates
 * where the column is a date column).
 */
function cellValue_(value, header, tz) {
  if (value === null || value === undefined || value === '') return '';

  if (Object.prototype.toString.call(value) === '[object Date]') {
    if (isNaN(value.getTime())) return '';
    if (AUDIT_HEADERS_[header]) return value.toISOString();
    if (TIME_HEADERS_[header]) return Utilities.formatDate(value, tz, 'HH.mm');
    return Utilities.formatDate(value, tz, 'dd-MMM-yyyy');
  }

  if (typeof value === 'number') {
    if (TIME_HEADERS_[header]) return numberToDotTime_(value);
    return value;
  }

  if (typeof value === 'string') {
    var text = value.trim();
    // Legacy code wrote dates as "'01-Oct-2026" to force text.
    if (/^'\d{1,2}-[A-Za-z]{3}-\d{2,4}$/.test(text)) {
      return text.slice(1);
    }
    return value;
  }

  return String(value);
}

/** Sheets day fraction (0.385) -> legacy "09.15"; clamps 24:00 to 00.00. */
function numberToDotTime_(n) {
  if (!isFinite(n)) return '';
  var total = Math.round((n - Math.floor(n)) * 1440);
  if (total >= 1440) total = 0;
  var h = Math.floor(total / 60);
  var m = total % 60;
  return pad2_(h) + '.' + pad2_(m);
}

function pad2_(n) {
  return String(n).length < 2 ? '0' + n : String(n);
}

/**
 * Convenience: log a size estimate without creating a file.
 * Run this first if the spreadsheet is large.
 */
function previewExportSize() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var bundle = buildExportBundle_(ss);
  var json = JSON.stringify(bundle);
  Logger.log('Estimated export size: %s bytes (%s KB)', json.length, Math.round(json.length / 1024));
  Logger.log('Rows per sheet: %s', JSON.stringify(bundle.meta.counts));
  return { bytes: json.length, counts: bundle.meta.counts };
}

/**
 * Convenience: export a single sheet as JSON text in the log.
 * Handy for debugging one mapping without downloading a full bundle.
 */
function previewSheetJson(sheetName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName || 'MASTER DATA');
  if (!sheet) {
    Logger.log('Sheet not found: %s', sheetName);
    return null;
  }
  var bundle = buildExportBundle_(ss);
  var json = JSON.stringify(bundle.sheets[sheetName] || {}, null, 2);
  Logger.log(json.slice(0, 4000));
  return json;
}

#!/usr/bin/env node
/**
 * LifeOS migration CLI
 * ═══════════════════════════════════════════════════════════════════
 * Reads a bundle produced by migration/export.gs and writes a v1 SQLite
 * database, then validates it and prints parity numbers.
 *
 * Usage:
 *   node tools/migrate.mjs --export migration/export.json
 *   node tools/migrate.mjs --export migration/export.json --out migration/lifeos.db
 *   node tools/migrate.mjs --export migration/export.json --dry-run
 *   node tools/migrate.mjs --export migration/export.json --strict
 *
 * Exit codes:
 *   0  migration + validation passed
 *   1  bad input, write error, or validation failure
 *   2  --strict and rows were rejected (nothing else failed)
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { migrateBundle } from '../src/data/migrate.js';
import { TABLE_ORDER } from '../src/data/tables.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

function parseArgs(argv) {
  const args = {
    exportFile: '',
    out: path.join(ROOT, 'migration', 'lifeos.db'),
    rejects: '',
    report: '',
    dryRun: false,
    strict: false
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    const next = () => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for ${token}`);
      return value;
    };

    if (token === '--export') args.exportFile = next();
    else if (token === '--out') args.out = path.resolve(next());
    else if (token === '--rejects') args.rejects = path.resolve(next());
    else if (token === '--report') args.report = path.resolve(next());
    else if (token === '--dry-run') args.dryRun = true;
    else if (token === '--strict') args.strict = true;
    else if (token === '--help' || token === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${token}`);
  }

  return args;
}

function usage() {
  console.log('Usage: node tools/migrate.mjs --export <bundle.json> [options]');
  console.log('');
  console.log('  --export <path>   Export bundle from migration/export.gs (required)');
  console.log('  --out <path>      SQLite output (default migration/lifeos.db)');
  console.log('  --rejects <path>  CSV of rejected rows (default next to --out)');
  console.log('  --report <path>   Also write the full JSON report');
  console.log('  --dry-run         Migrate into memory; write nothing except the report');
  console.log('  --strict          Exit 2 when any row was rejected');
}

function csvEscape(value) {
  const s = String(value ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(rejects) {
  const header = 'sheet,row,column,value,reason';
  const lines = rejects.map((r) =>
    [r.sheet, r.row, r.column, r.value, r.reason].map(csvEscape).join(',')
  );
  return [header, ...lines].join('\r\n') + '\r\n';
}

function formatCounts(counts) {
  return TABLE_ORDER.map((table) => `${table} ${counts[table]}`).join(' · ');
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`Error: ${error.message}`);
    usage();
    process.exitCode = 1;
    return;
  }

  if (args.help) {
    usage();
    return;
  }
  if (!args.exportFile) {
    console.error('Error: --export is required.');
    usage();
    process.exitCode = 1;
    return;
  }

  const exportPath = path.resolve(args.exportFile);
  if (!existsSync(exportPath)) {
    console.error(`Error: export bundle not found: ${exportPath}`);
    process.exitCode = 1;
    return;
  }

  let bundle;
  try {
    bundle = JSON.parse(readFileSync(exportPath, 'utf8'));
  } catch (error) {
    console.error(`Error: could not parse ${exportPath}: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const rejectsPath = args.rejects || path.join(path.dirname(args.out), 'rejects.csv');
  const filename = args.dryRun ? ':memory:' : args.out;

  if (!args.dryRun) {
    mkdirSync(path.dirname(args.out), { recursive: true });
    mkdirSync(path.dirname(rejectsPath), { recursive: true });
  }

  let result;
  try {
    result = migrateBundle(bundle, { filename });
  } catch (error) {
    console.error(`Error: migration failed: ${error.message}`);
    if (error.stack) console.error(error.stack);
    process.exitCode = 1;
    return;
  }

  const { imported, validation, parity, db } = result;
  const rejects = imported.rejects || [];

  if (!args.dryRun) {
    writeFileSync(rejectsPath, toCsv(rejects), 'utf8');
  }

  const meta = imported.meta.bundleMeta || {};
  console.log('LifeOS migration');
  console.log('─'.repeat(64));
  console.log(`Export      : ${exportPath}`);
  console.log(`Exported at : ${meta.exportedAt || '(unknown)'}`);
  console.log(`Timezone    : ${meta.timeZone || '(unknown)'}`);
  console.log(`Database    : ${args.dryRun ? '(in-memory dry run)' : filename}`);
  console.log('');
  console.log('Imported rows');
  for (const table of TABLE_ORDER) {
    console.log(`  ${table.padEnd(20)} ${String(imported.stats[table] ?? 0).padStart(6)}`);
  }
  console.log(`  ${'TOTAL'.padEnd(20)} ${String(Object.values(imported.stats).reduce((a, b) => a + b, 0)).padStart(6)}`);
  console.log('');
  console.log(`Database rows: ${formatCounts(validation.counts)}`);
  console.log('');

  const ranges = validation.dateRanges;
  const rangeText = (r) => `${r.min || '—'} → ${r.max || '—'}`;
  console.log('Date ranges');
  console.log(`  tracker : ${rangeText(ranges.tracker)}`);
  console.log(`  work    : ${rangeText(ranges.work)}`);
  console.log(`  food    : ${rangeText(ranges.food)}`);
  console.log(`  health  : ${rangeText(ranges.health)}`);
  console.log(`  notes   : ${rangeText(ranges.notes)}`);
  console.log('');

  if (imported.warnings.length) {
    console.log('Warnings');
    for (const w of imported.warnings) {
      const sample = w.samples && w.samples.length ? ` e.g. ${JSON.stringify(w.samples[0])}` : '';
      console.log(`  ⚠  ${w.code} ×${w.count} — ${w.message}${sample}`);
    }
    console.log('');
  }

  console.log(`Rejects: ${rejects.length}`);
  if (rejects.length) {
    const preview = rejects.slice(0, 5);
    for (const r of preview) {
      console.log(`  • ${r.sheet} row ${r.row} ${r.column}: ${r.reason} (${r.value})`);
    }
    if (rejects.length > preview.length) console.log(`  … ${rejects.length - preview.length} more`);
    if (!args.dryRun) console.log(`  written to ${rejectsPath}`);
    console.log('');
  }

  console.log('Validation');
  for (const check of validation.checks) {
    const mark = check.ok ? '✓' : '✗';
    console.log(`  ${mark} ${check.name}: ${typeof check.detail === 'object' ? JSON.stringify(check.detail) : check.detail}`);
  }
  console.log('');

  console.log('Parity (recomputed from the database via src/domain)');
  console.log(`  days with data : ${parity.daysWithData}`);
  console.log(`  completion     : ${parity.totals.yes}/${parity.totals.total} (${parity.totals.pct}%)`);
  console.log(`  streak         : current ${parity.streak.current}, longest ${parity.streak.longest}, total ${parity.streak.total}`);
  console.log(`  nutrition      : ${parity.nutrition.days} days, avg food ${parity.nutrition.avgFood}, avg workout ${parity.nutrition.avgWorkout}, avg watch ${parity.nutrition.avgWatch}, avg stored deficit ${parity.nutrition.avgStoredDeficit}`);
  console.log(`  notes          : ${parity.notes.done}/${parity.notes.items} done`);
  console.log('');

  if (args.report) {
    mkdirSync(path.dirname(args.report), { recursive: true });
    writeFileSync(
      args.report,
      JSON.stringify(
        {
          export: exportPath,
          generatedAt: new Date().toISOString(),
          imported,
          validation,
          parity
        },
        null,
        2
      ),
      'utf8'
    );
    console.log(`Report written to ${args.report}`);
  }

  db.close();

  if (!validation.ok) {
    console.log('RESULT: FAIL (validation errors)');
    process.exitCode = 1;
    return;
  }
  if (args.strict && rejects.length) {
    console.log(`RESULT: STRICT FAIL (${rejects.length} rejected row(s))`);
    process.exitCode = 2;
    return;
  }

  console.log('RESULT: PASS');
}

main();

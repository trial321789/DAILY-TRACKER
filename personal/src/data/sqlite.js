/**
 * SQLite writer (Node only).
 * ═══════════════════════════════════════════════════════════════════
 * Uses Node's built-in `node:sqlite` (Node >= 22.5), so the migration
 * tool has zero npm dependencies. The browser build will use a different
 * driver behind the same table/column contract.
 */

import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { TABLE_COLUMNS, TABLE_ORDER, DELETE_ORDER } from './tables.js';

const SCHEMA_SQL = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export function openDatabase(filename = ':memory:') {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys = ON');
  if (filename !== ':memory:') {
    try {
      db.exec('PRAGMA journal_mode = WAL');
    } catch (_) {
      // WAL is an optimisation, not a requirement.
    }
  }
  return db;
}

export function applySchema(db) {
  db.exec(SCHEMA_SQL);
}

function normalizeValue(value) {
  if (value === undefined) return null;
  if (value === true) return 1;
  if (value === false) return 0;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number' && !Number.isFinite(value)) return 0;
  return value;
}

export function insertRows(db, table, rows) {
  const columns = TABLE_COLUMNS[table];
  if (!columns) throw new Error(`Unknown table: ${table}`);
  if (!rows || !rows.length) return 0;

  const placeholders = columns.map(() => '?').join(', ');
  const sql = `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`;
  const statement = db.prepare(sql);

  let written = 0;
  for (const row of rows) {
    const values = columns.map((column) => normalizeValue(row[column]));
    statement.run(...values);
    written++;
  }
  return written;
}

export function clearAll(db) {
  for (const table of DELETE_ORDER) db.exec(`DELETE FROM ${table}`);
}

export function tableCounts(db) {
  const counts = {};
  for (const table of TABLE_ORDER) {
    const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get();
    counts[table] = Number(row.c) || 0;
  }
  return counts;
}

export function checkForeignKeys(db) {
  return db.prepare('PRAGMA foreign_key_check').all();
}

/** Run a function in a transaction; rolls back on throw. */
export function withTransaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (_) { /* already rolled back */ }
    throw error;
  }
}

/** Load the schema into a fresh in-memory database (test helper). */
export function createDatabase() {
  const db = openDatabase(':memory:');
  applySchema(db);
  return db;
}

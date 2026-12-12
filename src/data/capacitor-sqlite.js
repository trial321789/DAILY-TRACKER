/**
 * Capacitor SQLite bridge.
 * ═══════════════════════════════════════════════════════════════════
 * The native plugin is asynchronous, while the UI and the repository
 * interface are synchronous. The strategy is:
 *
 *   1. at boot, apply the schema and hydrate every table into memory;
 *   2. the UI runs on the synchronous memory repository;
 *   3. each write notifies this layer, which flushes the affected
 *      table(s) back to SQLite in the background (serialized queue).
 *
 * For a personal tracker the data is small, so a whole-table flush is
 * simpler and more robust than per-row diffing. Transactions use
 * `PRAGMA defer_foreign_keys` so parent rows can be rewritten while
 * children still reference them.
 *
 * This module never imports the Capacitor plugin: the caller passes the
 * open `SQLiteDBConnection`, so all of it is testable in Node with a
 * fake connection.
 */

/** Split a SQL script into statements, ignoring `--` comments. */
export function splitStatements(sql) {
  const withoutComments = String(sql || '')
    .split(/\r?\n/)
    .map((line) => {
      const index = line.indexOf('--');
      return index >= 0 ? line.slice(0, index) : line;
    })
    .join('\n');

  return withoutComments
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

/** Execute the schema on a Capacitor SQLite connection (idempotent DDL). */
export async function applySchema(db, schemaSql) {
  for (const statement of splitStatements(schemaSql)) {
    await db.execute(statement);
  }
}

/** Read every table into plain arrays. */
export async function loadTables(db, tableNames) {
  const tables = {};
  for (const table of tableNames) {
    const result = await db.query(`SELECT * FROM ${table}`);
    tables[table] = (result && result.values ? result.values : []).map((row) => ({ ...row }));
  }
  return tables;
}

function normalizeValue(value) {
  if (value === undefined) return null;
  if (value === true) return 1;
  if (value === false) return 0;
  if (typeof value === 'number' && !Number.isFinite(value)) return 0;
  return value;
}

/**
 * Replace one table's contents inside a transaction.
 * @param {object} db        Capacitor SQLite connection
 * @param {string} table
 * @param {object[]} rows
 * @param {string[]} columns  canonical column order
 */
export async function persistTable(db, table, rows, columns) {
  if (!Array.isArray(columns) || !columns.length) throw new Error(`No columns for table ${table}`);

  // The plugin's execute/run default to wrapping each call in its own
  // transaction; inside the explicit one below that fails with
  // "already in transaction". Pass transaction = false everywhere.
  await db.execute('PRAGMA defer_foreign_keys = ON', false);
  await db.beginTransaction();
  try {
    await db.run(`DELETE FROM ${table}`, [], false);

    if (rows && rows.length) {
      const placeholders = columns.map(() => '?').join(', ');
      const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`;
      for (const row of rows) {
        await db.run(sql, columns.map((column) => normalizeValue(row[column])), false);
      }
    }

    await db.commitTransaction();
  } catch (error) {
    try { await db.rollbackTransaction(); } catch (_) { /* already rolled back */ }
    throw error;
  }
}

/**
 * Background write-through queue.
 *
 * @param {object} input
 * @param {object} input.db        Capacitor SQLite connection
 * @param {object} input.tables    live table object (mutated by the memory repository)
 * @param {object} input.columns   table -> column names (TABLE_COLUMNS)
 * @param {(error:Error)=>void} [input.onError]
 */
export function createPersistence({ db, tables, columns, onError = (error) => console.error(error) }) {
  const dirty = new Set();
  let scheduled = false;
  let chain = Promise.resolve();

  async function flush() {
    scheduled = false;
    const pending = [...dirty];
    dirty.clear();

    for (const table of pending) {
      try {
        await persistTable(db, table, tables[table] || [], columns[table]);
      } catch (error) {
        onError(error);
      }
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    chain = chain.then(flush);
  }

  return {
    /** Called by the memory repository after every write. */
    onChange(table) {
      if (!columns[table]) return;
      dirty.add(table);
      schedule();
    },

    /** Resolves when everything scheduled so far has been written. */
    flush() {
      return chain;
    },

    /** Persist every table (first import). */
    flushAll() {
      for (const table of Object.keys(columns)) dirty.add(table);
      schedule();
      return chain;
    }
  };
}

/** True when no table has any row (first launch). */
export function isEmptyDatabase(tables) {
  return Object.values(tables || {}).every((rows) => !rows || rows.length === 0);
}

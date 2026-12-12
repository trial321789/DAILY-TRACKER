import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  splitStatements,
  applySchema,
  loadTables,
  persistTable,
  createPersistence,
  isEmptyDatabase
} from '../src/data/capacitor-sqlite.js';

const SCHEMA_SQL = readFileSync(
  new URL('../src/data/schema.sql', import.meta.url),
  'utf8'
);

/* ── fake Capacitor SQLite connection ─────────────────────────── */

class FakeDb {
  constructor({ values = {}, failOn = '' } = {}) {
    this.values = values;
    this.failOn = failOn;
    this.calls = [];
    this.transactions = [];
    this.inTransaction = false;
  }

  async execute(sql, transaction = true) {
    this.calls.push({ kind: 'execute', sql, transaction });
    if (transaction) await this.auto(() => {});
  }

  async query(sql, values = []) {
    this.calls.push({ kind: 'query', sql, values });
    const match = sql.match(/FROM\s+(\w+)/i);
    return { values: (this.values[match ? match[1] : ''] || []).map((row) => ({ ...row })) };
  }

  async run(sql, values = [], transaction = true) {
    this.calls.push({ kind: 'run', sql, values, transaction });
    const work = () => {
      if (this.failOn && sql.includes(this.failOn)) throw new Error('boom');
      return { changes: { changes: 1, lastId: 0, values: [] } };
    };
    return transaction ? this.auto(work) : work();
  }

  // The real plugin opens its own transaction unless told not to, and
  // refuses to begin one inside another.
  async auto(work) {
    await this.beginTransaction();
    try {
      const result = work();
      await this.commitTransaction();
      return result;
    } catch (error) {
      await this.rollbackTransaction();
      throw error;
    }
  }

  async beginTransaction() {
    if (this.inTransaction) throw new Error('Already in transaction');
    this.inTransaction = true;
    this.transactions.push('BEGIN');
  }

  async commitTransaction() {
    this.inTransaction = false;
    this.transactions.push('COMMIT');
  }

  async rollbackTransaction() {
    this.inTransaction = false;
    this.transactions.push('ROLLBACK');
  }
}

/* ── statements ──────────────────────────────────────────────── */

test('statements split on semicolons and drop comments', () => {
  const sql = [
    '-- a comment with ; inside',
    'PRAGMA foreign_keys = ON;',
    'CREATE TABLE a (x TEXT);',
    '',
    '-- trailing comment',
    'CREATE VIEW v AS SELECT 1;'
  ].join('\n');

  assert.deepEqual(splitStatements(sql), [
    'PRAGMA foreign_keys = ON',
    'CREATE TABLE a (x TEXT)',
    'CREATE VIEW v AS SELECT 1'
  ]);
  assert.deepEqual(splitStatements(''), []);
  assert.deepEqual(splitStatements(null), []);
});

test('the real schema is executed statement by statement', async () => {
  const db = new FakeDb();
  await applySchema(db, SCHEMA_SQL);

  assert.ok(db.calls.length > 20);
  assert.equal(db.calls[0].sql, 'PRAGMA foreign_keys = ON');
  assert.ok(db.calls.some((call) => call.sql.startsWith('CREATE TABLE IF NOT EXISTS tasks')));
  assert.ok(db.calls.some((call) => call.sql.startsWith('CREATE VIEW IF NOT EXISTS v_day_completion')));
});

/* ── hydrate ─────────────────────────────────────────────────── */

test('tables are hydrated as plain copies', async () => {
  const db = new FakeDb({
    values: {
      settings: [{ key: 'a', value: '1' }],
      tasks: [{ id: 'wake-up' }]
    }
  });

  const tables = await loadTables(db, ['settings', 'tasks', 'empty']);
  assert.deepEqual(tables.settings, [{ key: 'a', value: '1' }]);
  assert.deepEqual(tables.tasks, [{ id: 'wake-up' }]);
  assert.deepEqual(tables.empty, []);

  tables.settings[0].value = 'changed';
  assert.equal(db.values.settings[0].value, '1', 'rows are copies');
});

/* ── write-through ──────────────────────────────────────────── */

test('a table is replaced inside a transaction', async () => {
  const db = new FakeDb();
  await persistTable(
    db,
    'settings',
    [
      { key: 'a', value: '1', updated_at: 'now' },
      { key: 'b', value: undefined, updated_at: 'now' }
    ],
    ['key', 'value', 'updated_at']
  );

  assert.deepEqual(db.transactions, ['BEGIN', 'COMMIT']);
  assert.equal(db.calls[0].sql, 'PRAGMA defer_foreign_keys = ON');

  const runs = db.calls.filter((call) => call.kind === 'run');
  assert.ok(runs.every((call) => call.transaction === false), 'no nested transactions');
  assert.equal(db.calls[0].transaction, false);
  assert.equal(runs[0].sql, 'DELETE FROM settings');
  assert.match(runs[1].sql, /^INSERT INTO settings \(key, value, updated_at\) VALUES \(\?, \?, \?\)$/);
  assert.deepEqual(runs[1].values, ['a', '1', 'now']);
  assert.deepEqual(runs[2].values, ['b', null, 'now']);
});

test('a failed table write rolls back and rethrows', async () => {
  const db = new FakeDb({ failOn: 'INSERT INTO settings' });

  await assert.rejects(
    () => persistTable(db, 'settings', [{ key: 'a' }], ['key', 'value', 'updated_at']),
    /boom/
  );
  assert.deepEqual(db.transactions, ['BEGIN', 'ROLLBACK']);
});

test('persistence coalesces changes per table and flushes all on demand', async () => {
  const db = new FakeDb();
  const tables = {
    settings: [{ key: 'a', value: '1', updated_at: 'now' }],
    tasks: [{ id: 't1' }]
  };
  const columns = {
    settings: ['key', 'value', 'updated_at'],
    tasks: ['id']
  };

  const persistence = createPersistence({ db, tables, columns, onError: () => {} });

  persistence.onChange('settings');
  persistence.onChange('settings');
  persistence.onChange('tasks');
  persistence.onChange('not-a-table');
  await persistence.flush();

  const deletes = db.calls.filter((call) => call.kind === 'run' && call.sql.startsWith('DELETE FROM'));
  assert.deepEqual(deletes.map((call) => call.sql), ['DELETE FROM settings', 'DELETE FROM tasks']);

  persistence.onChange('tasks');
  await persistence.flushAll();
  assert.equal(
    db.calls.filter((call) => call.kind === 'run' && call.sql === 'DELETE FROM settings').length,
    2
  );
});

test('persistence reports errors and keeps the queue alive', async () => {
  const db = new FakeDb({ failOn: 'INSERT INTO tasks' });
  const errors = [];
  const persistence = createPersistence({
    db,
    tables: { tasks: [{ id: 't1' }] },
    columns: { tasks: ['id'] },
    onError: (error) => errors.push(error.message)
  });

  persistence.onChange('tasks');
  await persistence.flush();
  assert.deepEqual(errors, ['boom']);

  persistence.onChange('tasks');
  await persistence.flush();
  assert.deepEqual(errors, ['boom', 'boom'], 'the queue still runs after a failure');
});

test('an empty database is detected', () => {
  assert.equal(isEmptyDatabase({ a: [], b: [] }), true);
  assert.equal(isEmptyDatabase({ a: [], b: [{ id: 1 }] }), false);
  assert.equal(isEmptyDatabase({}), true);
});

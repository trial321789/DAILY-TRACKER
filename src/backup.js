/**
 * Local backup and restore.
 * ═══════════════════════════════════════════════════════════════════
 * Android cannot ask "keep data?" at uninstall time (the app is being
 * deleted), so the app saves a backup of every table to Downloads
 * whenever it goes to the background. After a reinstall, the first
 * launch offers to restore that file (Keep data) or start fresh.
 *
 * The format is the app's own tables, not the legacy Sheets bundle, so
 * restore is a straight table replacement on any adapter.
 */

import { TABLE_ORDER } from './data/tables.js';

export const BACKUP_APP = 'daily-tracker';
export const BACKUP_VERSION = 1;
export const BACKUP_FILE = 'daily-tracker-backup.json';

export function buildBackup(tables, now = new Date().toISOString()) {
  const snapshot = {};
  for (const table of TABLE_ORDER) snapshot[table] = (tables && tables[table]) || [];

  return JSON.stringify(
    {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      savedAt: now,
      tables: snapshot
    },
    null,
    2
  );
}

export function parseBackup(text) {
  let bundle;
  try {
    bundle = JSON.parse(String(text || ''));
  } catch (_) {
    throw new Error('That file is not valid JSON');
  }

  if (!bundle || bundle.app !== BACKUP_APP || !bundle.tables) {
    throw new Error('That is not a Daily Tracker backup');
  }

  const tables = {};
  for (const table of TABLE_ORDER) {
    tables[table] = Array.isArray(bundle.tables[table]) ? bundle.tables[table] : [];
  }

  return { tables, savedAt: bundle.savedAt || '' };
}

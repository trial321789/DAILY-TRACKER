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

/* ── encryption (WebCrypto: PBKDF2 + AES-GCM) ─────────────────── */

export const BACKUP_ENCRYPTED_VERSION = 2;
export const PBKDF2_ITERATIONS = 210000;

function subtle() {
  const api = globalThis.crypto && globalThis.crypto.subtle;
  if (!api) throw new Error('Encryption is not available on this device');
  return api;
}

function toBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function fromBase64(text) {
  return Uint8Array.from(atob(String(text || '')), (char) => char.charCodeAt(0));
}

async function deriveKey(passphrase, salt) {
  const api = subtle();
  const material = await api.importKey(
    'raw',
    new TextEncoder().encode(String(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return api.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/** True when the text is an encrypted backup envelope. */
export function isEncryptedBackup(text) {
  try {
    const bundle = JSON.parse(String(text || ''));
    return Boolean(bundle && bundle.encrypted && bundle.data);
  } catch (_) {
    return false;
  }
}

/**
 * Encrypt a plain backup with a password. The result is still the app's
 * backup envelope (with `encrypted: true`), so it can be saved or shared
 * like a normal backup.
 */
export async function encryptBackup(plainText, passphrase) {
  const password = String(passphrase || '');
  if (password.length < 4) throw new Error('Use a password with at least 4 characters');

  const api = subtle();
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const data = await api.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plainText)
  );

  return JSON.stringify(
    {
      app: BACKUP_APP,
      version: BACKUP_ENCRYPTED_VERSION,
      encrypted: true,
      algorithm: 'AES-GCM',
      kdf: `PBKDF2-SHA256-${PBKDF2_ITERATIONS}`,
      salt: toBase64(salt),
      iv: toBase64(iv),
      data: toBase64(new Uint8Array(data))
    },
    null,
    2
  );
}

/**
 * Decrypt an envelope back to the plain backup text. Plain backups pass
 * through unchanged, so restore can call this unconditionally.
 */
export async function decryptBackup(text, passphrase) {
  let bundle;
  try {
    bundle = JSON.parse(String(text || ''));
  } catch (_) {
    throw new Error('That file is not valid JSON');
  }

  if (!bundle || !bundle.encrypted) return String(text || '');
  if (!bundle.salt || !bundle.iv || !bundle.data) {
    throw new Error('That encrypted backup is incomplete');
  }

  try {
    const key = await deriveKey(String(passphrase || ''), fromBase64(bundle.salt));
    const plain = await subtle().decrypt(
      { name: 'AES-GCM', iv: fromBase64(bundle.iv) },
      key,
      fromBase64(bundle.data)
    );
    return new TextDecoder().decode(plain);
  } catch (_) {
    throw new Error('Wrong password (or the file is damaged)');
  }
}

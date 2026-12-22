/**
 * Google Drive app-data backup.
 * ═══════════════════════════════════════════════════════════════════
 * Uses the Drive `appDataFolder` space: a hidden folder owned by the
 * user's Google account that only this app can see. The backup JSON is
 * uploaded there after a Google sign-in and downloaded on another
 * device after logging in with the same account.
 *
 * Pure request helpers: the caller passes an access token and fetch, so
 * this is testable in Node with a fake fetch.
 */

export const BACKUP_NAME = 'daily-tracker-backup.json';
const FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';

function authHeaders(token) {
  return { Authorization: `Bearer ${token}` };
}

/** The most recent cloud backup file, or null. */
export async function findBackupFile(token, fetchImpl = fetch) {
  const query = encodeURIComponent(`name='${BACKUP_NAME}' and trashed=false`);
  const response = await fetchImpl(
    `${FILES_URL}?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime)`,
    { headers: authHeaders(token) }
  );
  if (!response.ok) throw new Error(`Drive lookup failed (${response.status})`);
  const payload = await response.json();
  return (payload.files && payload.files[0]) || null;
}

/** Create or replace the backup file. */
export async function uploadBackup(token, content, fetchImpl = fetch) {
  const existing = await findBackupFile(token, fetchImpl);

  if (existing) {
    const response = await fetchImpl(`${UPLOAD_URL}/${existing.id}?uploadType=media`, {
      method: 'PATCH',
      headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
      body: content
    });
    if (!response.ok) throw new Error(`Drive upload failed (${response.status})`);
    return { id: existing.id, updated: true };
  }

  const boundary = 'daily-tracker-boundary';
  const metadata = JSON.stringify({ name: BACKUP_NAME, parents: ['appDataFolder'] });
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: application/json\r\n\r\n' +
    `${content}\r\n` +
    `--${boundary}--`;

  const response = await fetchImpl(`${UPLOAD_URL}?uploadType=multipart`, {
    method: 'POST',
    headers: {
      ...authHeaders(token),
      'Content-Type': `multipart/related; boundary=${boundary}`
    },
    body
  });
  if (!response.ok) throw new Error(`Drive upload failed (${response.status})`);

  const created = await response.json();
  return { id: created.id, updated: false };
}

/** Download the cloud backup, or null when there is none. */
export async function downloadBackup(token, fetchImpl = fetch) {
  const existing = await findBackupFile(token, fetchImpl);
  if (!existing) return null;

  const response = await fetchImpl(`${FILES_URL}/${existing.id}?alt=media`, {
    headers: authHeaders(token)
  });
  if (!response.ok) throw new Error(`Drive download failed (${response.status})`);

  return { text: await response.text(), modifiedTime: existing.modifiedTime || '' };
}

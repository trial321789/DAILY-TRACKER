# Signing — one key, every PC (permanent)

Android only installs an update over an app signed with the **same key**.
Each PC used to fall back to its own debug key, so builds alternated
signatures and updates kept failing. That is fixed permanently:

- The **one shared release keystore** lives outside the repo at
  `%USERPROFILE%\.daily-tracker-signing\`
  (`daily-tracker.keystore` + `keystore.properties`).
- The user environment variable **`DAILY_TRACKER_SIGNING_DIR`** points
  both apps' builds (`personal/android`, `sale/android`) at it.
- If no key is configured, package builds **fail loudly** instead of
  silently using a debug key. Throwaway builds: `-PallowUnsigned`.

## One-time setup (per PC)

1. On the personal PC copy `daily-tracker.keystore` and
   `keystore.properties` to a private folder (USB stick etc. — never git,
   never commit them).
2. On this PC run:

   ```powershell
   powershell -ExecutionPolicy Bypass -File tools\setup-signing.ps1 -SourceDir <that-folder>
   ```

3. Verify any time with:

   ```powershell
   powershell -ExecutionPolicy Bypass -File tools\verify-signing.ps1
   ```

   Exit 0 = this PC signs releases correctly. Exit 2 = not set up yet.

## The key

| | |
|---|---|
| Alias | `daily-tracker` |
| SHA-1 | `pinned locally` |
| SHA-256 | `pinned locally` |

This is the shared key (`shared-key-alias`), adopted as the shared key
so both PCs sign identically. The MD with the key data for the personal
PC is `OFFICE-KEY.md` (local only — never commit it). The SHA-1 is what
`verify-signing.ps1` checks.

The same key signs both apps today. If the sale app ever gets its own
keystore, give it its own folder (`DAILY_TRACKER_SIGNING_DIR` is shared,
so point the sale build at a second variable then) — and accept one
reinstall for that app.

## Rules

- Never commit the keystore or `keystore.properties` (both git-ignored).
- Never build a release on a PC whose `verify-signing.ps1` doesn't pass.
- Rotating the key is a one-time reinstall for users (uninstall →
  install → Keep data), then update the fingerprints in this file and in
  `tools/verify-signing.ps1`.
# NOTE: keep the SHA-256 colonisation in sync with apksigner output when rotating.

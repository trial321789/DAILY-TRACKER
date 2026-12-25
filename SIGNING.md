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
| SHA-1 | `32:92:DA:43:9F:69:23:15:A6:90:16:D4:32:5A:B9:88:78:C2:3C:7E` |
| SHA-256 | `00:BB:CC:BC:C8:52:75:7A:9E:72:D2:E9:97:62:AC:35:F8:FB:7B:58:1F:78:1A:9A:55:C1:0A:1E:73:A7:88:AA` |

(SHA-256 above is the colonised form of the published APK digest; the
SHA-1 is what `verify-signing.ps1` checks.)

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

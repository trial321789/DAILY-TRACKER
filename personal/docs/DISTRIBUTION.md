# Distribution, signing and Google auth

How the app gets to a phone today, and what to do before it goes wider.

## Today (sideload + self-update)

- The APK is published as a GitHub release asset (`lifeos.apk`) and the
  app updates itself: it reads `version.json` and downloads the new APK
  (`src/updater.js`, `UpdaterPlugin.java`).
- Updates install only over a build with the **same signing key**. The
  key lives outside the repo in `%USERPROFILE%\.daily-tracker-signing\`,
  referenced by the `DAILY_TRACKER_SIGNING_DIR` user environment variable
  - **never committed**. `tools/setup-signing.ps1` (repo root) installs
  it once per PC; `tools/verify-signing.ps1` checks it. See `SIGNING.md`.
- Builds refuse to package without the key instead of silently falling
  back to a PC debug key (`-PallowUnsigned` for throwaway builds).
- One reinstall is needed whenever the key changes (uninstall, install,
  then "Keep data" restores the backup from Downloads).

## The signing key

Alias `daily-tracker`, shared by both apps:

| | |
|---|---|
| SHA-1   | `32:92:DA:43:9F:69:23:15:A6:90:16:D4:32:5A:B9:88:78:C2:3C:7E` |
| SHA-256 | `00:BB:CC:BC:C8:52:75:7A:9E:72:D2:E9:97:62:AC:35:F8:FB:7B:58:1F:78:1A:9A:55:C1:0A:1E:73:A7:88:AA` |

This is the rotated key (the previous one was committed to this public
repo once and must be treated as public).

## Building a Play-ready bundle

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21.0.12.1'
npm run build:web
npx cap sync android
cd android
.\gradlew bundleRelease
```

The result is `android/app/build/outputs/bundle/release/app-release.aab`
(verified to build). It is signed with the local key when
`keystore.properties` is present.

For the Play Store:

1. Create the app in the Play Console (`com.lifeos.tracker`).
2. Enable **Play App Signing**; upload the AAB with your local key as the
   *upload key*.
3. Keep the upload key safe (Play needs the same key for every upload).
4. Fill the Data safety form: data stays on the device; optional backups
   go to the user's Downloads or their own Google Drive.

## Google sign-in / Drive backup (removed)

Google sign-in and Drive backup were removed from the app. Backups stay
local: they are written to Downloads, can be shared by the user (mail /
Drive) and restored from a file. Nothing in the app talks to Google now.

If it is ever added back, use the Google Cloud console (Android + Web
OAuth clients with the app's package name and signing SHA-1, Drive
appdata scope) and a native bridge - the previous implementation is in
the git history.
## Privacy

- Data lives in SQLite on the phone; nothing is sent anywhere by default.
- Backups are written to Downloads (optionally AES-GCM encrypted with a
  password) and can be shared by the user.
- No accounts, servers or analytics are involved in the local app.

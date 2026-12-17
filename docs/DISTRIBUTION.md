# Distribution, signing and Google auth

How the app gets to a phone today, and what to do before it goes wider.

## Today (sideload + self-update)

- The APK is published as a GitHub release asset (`lifeos.apk`) and the
  app updates itself: it reads `version.json` and downloads the new APK
  (`src/updater.js`, `UpdaterPlugin.java`).
- Updates install only over a build with the **same signing key**. The
  key lives in `android/app/daily-tracker.keystore` with its passwords in
  `android/keystore.properties` - both are **local, never committed**.
  Copy both files to any PC that builds.
- One reinstall is needed whenever the key changes (uninstall, install,
  then "Keep data" restores the backup from Downloads).

## The signing key

`android/app/daily-tracker.keystore`, alias `daily-tracker`:

| | |
|---|---|
| SHA-1   | `32:18:2C:0A:0C:2E:FC:FA:C2:D1:DE:85:C9:E8:14:86:F3:FA:01:A0` |
| SHA-256 | `0E:93:71:4C:DB:94:6E:1A:09:D6:BE:3E:17:43:C1:AC:13:F8:39:F0:58:83:FC:82:DD:43:21:D7:5D:9E:23:2E` |

The key was committed to this public repo once in the past. Treat it as
public: anyone could sign an "update" that installs over it. Rotating it
(one reinstall) is recommended before distributing to other people.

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

## Google sign-in / Drive backup

The cloud sync seam (`src/google-auth.js`, `src/cloud.js`) needs an OAuth
client from the Google Cloud console:

1. Create an **Android OAuth client** with package name
   `com.lifeos.tracker` and the SHA-1 above.
2. If the app comes from Play, add the **SHA-1 that Play App Signing
   shows** as well - the installed APK is re-signed by Google, so the
   upload key fingerprint alone will not match.
3. Use the Drive **appDataFolder** scope for the backup file.

Until that client exists, the Google buttons only show the seam message;
everything else works offline.

## Privacy

- Data lives in SQLite on the phone; nothing is sent anywhere by default.
- Backups are written to Downloads (optionally AES-GCM encrypted with a
  password) and can be shared by the user.
- No accounts, servers or analytics are involved in the local app.

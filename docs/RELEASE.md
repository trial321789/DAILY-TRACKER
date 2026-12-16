# Release checklist

**One command does everything:**

```powershell
powershell -ExecutionPolicy Bypass -File tools/release.ps1 -Message "feat(...): what changed"
```

It bumps the version, builds the web bundle and the APK, pushes the
code, publishes the APK release and deletes the previous release. The
manual steps below are the same thing written out, for reference.

Every change that ships must go through **all four steps**. Skipping the
last two leaves the phone on an old version, and skipping the third
leaves the APK release pointing at code that is not on GitHub.

## 1. Build

```powershell
# bump both numbers in android/app/build.gradle
# (versionCode +1, versionName the next 2.x)
# then update version.json with the same numbers

node tools/build-web.mjs
npx cap sync android
cd android
.\gradlew assembleDebug --no-daemon --max-workers=2
```

The APK is `android/app/build/outputs/apk/debug/app-debug.apk`
(git-ignored: it is never committed, only published as a release asset).

## 2. Verify the APK

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0\aapt.exe" dump badging `
  android/app/build/outputs/apk/debug/app-debug.apk | Select-String "^package:"
```

`versionCode`/`versionName` must match `version.json`.

## 3. Push the code

```powershell
git add -A
git commit -m "<type>(<scope>): <what changed>"
git push origin main
git rev-parse HEAD origin/main   # both must be the same commit
```

## 4. Publish the APK release

- Create a GitHub release tagged `apk-<versionCode>`.
- Upload the APK as the asset **`lifeos.apk`**.
- Delete the previous release and its tag (only the latest is kept).

Stable download URL:
`https://github.com/trial321789/DAILY-TRACKER/releases/latest/download/lifeos.apk`

## 5. Final check

- The GitHub releases page shows only the new release.
- `version.json` on `main` has the new versionCode.
- The phone's in-app update prompt offers the new version.

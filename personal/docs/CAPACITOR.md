# Capacitor + SQLite

> The native packaging path. Web preview and tests stay dependency-free;
> the Capacitor toolchain is only needed to build the app.

---

## 1. What is installed

| Package | Version | Role |
|---|---|---|
| `@capacitor/core` | 8.6.x | native bridge |
| `@capacitor/cli` | 8.6.x | `cap` commands (dev) |
| `@capacitor/android` | 8.6.x | Android platform (dev) |
| `@capacitor-community/sqlite` | 8.1.x | SQLite plugin (Android/iOS/web) |
| `esbuild` | 0.28.x | bundles the ES-module UI into `dist/assets/app.js` |

`capacitor.config.json`:

```json
{ "appId": "com.lifeos.tracker", "appName": "LifeOS Tracker", "webDir": "dist" }
```

The generated native project is `android/`. Its `.gitignore` already
excludes copied web assets, Gradle output and the local plugin copy.

---

## 2. How data flows on the device

The SQLite plugin is **asynchronous**; the UI and the repository
interface are synchronous. Rather than making every view async, the app
uses a hydrate → in-memory → write-through design:

```
boot
  │  @capacitor-community/sqlite
  ▼
SQLite  ── applySchema(schema.sql) ── hydrate all tables
  │
  ▼
memory repository (synchronous, same interface as src/data/repository.js)
  │  onChange(table)
  ▼
persistence queue ── whole-table transaction ── SQLite
```

- `src/data/capacitor-sqlite.js` owns the bridging: statement
  splitting, schema application, hydration, transactional table writes
  and the coalescing write queue.
- `src/data/memory-repository.js` is the synchronous cache the UI
  reads and writes. Every write calls `onChange(table)`.
- Writes are serialized: a table changed ten times while the queue is
  busy is written once, after all of them.
- Each table write is `DELETE` + `INSERT` inside one transaction with
  `PRAGMA defer_foreign_keys = ON`, so parent rows can be replaced while
  children still reference them. Final state is still FK-checked at
  commit.
- The data set is a personal tracker (thousands of rows at most), so a
  whole-table write is simpler and safer than row diffing. If it ever
  matters, `persistTable` is the only function to optimise.

The Node SQLite path (`src/data/sqlite.js` + `repository.js`) is still
the reference implementation used by the migration CLI and tests.

---

## 3. Commands

```powershell
npm install                                  # Capacitor + esbuild
npm run build:web                            # src/ -> dist/
npx cap sync android                         # build + copy into android/
npx cap open android                         # open in Android Studio
```

`npm run cap:sync` does the first two (build + sync) in one step.

The web UI is a plain static app, so it can also be served directly:

```powershell
node tools/serve.mjs
# http://localhost:8787/src/ui/        (unbundled, demo/legacy modes)
# http://localhost:8787/dist/index.html (bundled, what Capacitor ships)
```

---

## 4. Build requirements

Building the APK needs:

- **JDK 21** (Android Gradle Plugin 8.x / Capacitor 8).
- **Android SDK 36** with build tools, plus `ANDROID_HOME` or a
  `android/local.properties` pointing at it.
- Gradle (wrapped via `android/gradlew`).

Android Studio provides the SDK (platform 36, build tools). Its bundled
JBR may be newer than Gradle 8.14.3 supports (Java 25 fails with
`Unsupported class file major version 69`), so `JAVA_HOME` must point at a
JDK 21. Then run:

```powershell
$env:JAVA_HOME = '<path-to-jdk-21>'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
cd android
.\gradlew assembleDebug --no-daemon --max-workers=2
```

If the repo is on a network share, map it to a drive first
(`net use T: \\server\c$`): `cmd.exe` cannot start Gradle from a UNC
working directory. Missing SDK packages can be installed with
`sdkmanager "platforms/android-36" "build-tools/35.0.0"` (Gradle's own
auto-install is unreliable when a previous attempt left files in
`%LOCALAPPDATA%\Android\Sdk\.temp`).

Output: `android/app/build/outputs/apk/debug/app-debug.apk`.

---

## 4b. Low-resource / shared machine

The build is a short CPU/RAM spike, not a permanent change. On a shared
8 GB Windows machine (this one: i5-12400, 8 GB, ~19 GB free on the
238 GB SSD, used by five people):

| Activity | Cost | Notes |
|---|---|---|
| `node --test` / `build:web` | a few hundred MB, seconds | safe any time |
| Gradle APK build | 2–4 GB peak, 1–3 min | the main contention point |
| Android SDK | ~3–6 GB disk | install once, share via `ANDROID_HOME` |
| Gradle caches | ~2–3 GB disk | per user by default |
| JDK 21 | ~300 MB disk | can coexist with the installed Java 8 |
| Android emulator | 8–10 GB disk + 2–4 GB RAM | **skip it**, use a USB phone |

Recommendations:

- Install the SDK once in a shared location (e.g. `C:\Android\Sdk`) and
  set `ANDROID_HOME` machine-wide, instead of per user.
- Do not install emulator system images; test on a physical device over
  USB (ADB) or just build the APK and copy it.
- Build with reduced parallelism and without a lingering daemon:

  ```powershell
  cd android
  .\gradlew assembleDebug --no-daemon --max-workers=2
  ```

- `android/gradle.properties` already caps the Gradle JVM at
  `-Xmx1536m`; `--max-workers=2` limits the extra compiler workers.
- Run the build when the other users are not doing heavy work; 8 GB
  shared five ways is the bottleneck, not the CPU.
- Keep Java 8 as the system default if other apps need it and point
  `JAVA_HOME` at JDK 21 only for the Gradle command.

---

## 5. Getting data into the app

First launch seeds itself: `src/ui/seed.json` (a Google Sheet export,
bundled by `tools/build-web.mjs` into `dist/assets/seed.json`) is imported
into the empty SQLite database at boot. Later launches keep whatever is in
the database, so entries made in the app are never overwritten.

The app also saves its own backup (`daily-tracker-backup.json`, every
table as JSON) to Downloads whenever it goes to the background, and
Settings has **Save backup now** / **Restore backup** (system file
picker). After a reinstall the first launch asks **Keep data** or
**Start fresh**. Android cannot intercept uninstall itself, so this is
the closest the platform allows.

## 5b. Notifications

`src/notifications.js` builds the schedule from the same tables the UI
reads: calendar reminders (time minus `remind_min`), countdowns on their
deadline, a morning plan and an evening report reminder for work days,
health hours from 9 am to 6 pm, To Do tasks for today and tomorrow at
their planned time, and a nightly check-in at 21:30. It is rescheduled on
boot and after every write (coalesced), and uses
`@capacitor/local-notifications` (8.x line, matching Capacitor 8). Times
are constants at the top of the module.

Everything is scheduled as explicit **one-shot** alarms for the coming
days, never with `every`/`repeats`: the plugin restarts repeating alarms
from "now + interval" each time they are scheduled, and the app
reschedules on every launch, so repeating alarms were pushed forward
forever and never fired.

Notifications carry **Yes/No action buttons** (`ACTION_TYPE`). An action
only updates data — it never navigates the app: Yes on a water nudge adds
a drink, Yes/No on a task reminder saves that status, and anything else
is just dismissed. When the app was not in front, `AppControl` sends the
task back to the background once the change is saved, so the tap stays an
update instead of an app session. Every nudge fires **2 minutes before**
its event. Water and break are separate notifications (the water body
names the time) and vanish after **5 minutes**; everything else is
cancelled 15 minutes after it fires if it was not answered (native
cleanup alarms, so it works while the app is closed). Settings in the
drawer shows the schedule status (YES/NO + count, plus "exact alarms off"
when Android withholds exact timing), has a **Send test notification**
button and a **Test alarm** button. The alarm is a real full-screen
alarm screen (native `AlarmActivity`): it shows over the lock screen,
rings with the notification sound, vibrates, and has Dismiss plus
"Remind me later" (5/10/15/30 minutes). Calendar reminders are scheduled
through the native `Alarm` plugin, so every reminder keeps its own
full-screen alarm instead of a plain notification.

## 5d. Home-screen notes widget

`NotesWidgetProvider` adds a **Quick notes** widget: one row per note type
(positive, improve, common, learned, office) with today's count and latest
note, plus a mic at the top right. A row opens `NotesListActivity` (today's
notes for that type with add / edit / delete), and the mic opens
`QuickNoteActivity` already listening. Saving writes the note straight into
the app's SQLite database (`NoteStore`), so it is stored without opening the
app, and refreshes the widget. The note is also kept in a small pending queue
(`QuickNotes` plugin) that the app merges on its next launch, in case a
running in-memory copy rewrites the notes table.

## 5e. Voice to text

The native `Voice` plugin wraps Android's speech recognizer (English `en-IN`
or Tamil `ta-IN`; Tanglish is spoken Tamil, so it uses the Tamil recognizer).
`src/domain/voice-input.js` parses the transcript into a reminder draft
(time, date words like tomorrow/naalai, English, Tamil script and Tanglish
keywords such as `maniku` or `nyabaga paduthu`). The Reminders tab has a
**Speak** button and a language choice: the parsed draft fills the add form
and is only saved after the user confirms. The widget activities use the
same recognizer.

Permissions and the exact-alarm receivers come from the plugin manifest;
Android 13+ asks for notification permission on first schedule, and
Android 12+ may ask for "Alarms & reminders" separately.

---

## 5c. Self-update (no Play Store)

Every launch checks `version.json` on the `main` branch of the GitHub
repo and compares `versionCode` with the one compiled into the APK
(`android/app/build.gradle`, injected by `tools/build-web.mjs`). If the
published one is newer, the native `Updater` plugin
(`android/.../UpdaterPlugin.java`) downloads the APK from the GitHub
release and opens the system installer. Android never allows a silent
install: the user confirms, and the first time the app needs the
"Install unknown apps" permission (the app opens that settings page).

The drawer shows the result as YES/NO with a message. A newer version
opens a popup with **Update** and **Later**: nothing is downloaded until
Update is tapped.

Publishing a new version:

1. Bump `versionCode` / `versionName` in `android/app/build.gradle`.
2. `npm run build:web`, `npx cap sync android`, `gradlew assembleDebug`.
3. Create/update `version.json` (same numbers, `apkUrl` unchanged).
4. Upload the APK as the release asset named `lifeos.apk` on GitHub
   (`releases/latest/download/lifeos.apk` is the stable URL).
5. Delete the previous release and its tag: only the latest APK is kept
   (the user does not want old releases piling up).
6. Commit and push.

Android only installs an update over a build signed with the same key.
The signing key is **not in the repo**: keep `android/app/daily-tracker.keystore`
and `android/keystore.properties` (store/key passwords, alias) on each
machine that builds, and copy both files to a new PC. Without them the
build falls back to that machine's debug key and installs will conflict.
The key was committed once in the past, so treat it as known and rotate
it (with one reinstall) before distributing widely.

## 6. Testing without a device

`tests/capacitor-sqlite.test.mjs` runs the bridge against a fake
`SQLiteDBConnection` implementing the documented plugin surface
(`execute`, `query`, `run`, `beginTransaction`, `commitTransaction`,
`rollbackTransaction`). It covers statement splitting, schema
application, hydration, transactional writes, rollback on failure and
queue coalescing. The plugin itself is only exercised on a device.

---

## 7. Not done yet

- Sync back to the Google Sheet: the app is device-first; the sheet
  snapshot is only the first-launch seed.
- iOS platform (`npx cap add ios`, needs macOS).
- PWA/offline shell for the browser.
- In-app export (the SQLite file is the backup today).
- Encryption at rest (`@capacitor-community/sqlite` supports it; the key
  UX belongs with accounts in Phase 3).

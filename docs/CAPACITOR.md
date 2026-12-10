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

## 4. Build requirements (not present on this machine)

Building the APK needs:

- **JDK 21** (Android Gradle Plugin 8.x / Capacitor 8).
- **Android SDK 36** with build tools, plus `ANDROID_HOME` or a
  `android/local.properties` pointing at it.
- Gradle (wrapped via `android/gradlew`).

This machine has Java 8 and no Android SDK, so the JavaScript side is
complete and unit-tested, but `gradlew assembleDebug` cannot run here.
Install Android Studio (it bundles JDK 21 and SDK 36) and open the
`android/` folder, or set `JAVA_HOME`/`ANDROID_HOME` and run:

```powershell
cd android
.\gradlew assembleDebug
```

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

First launch has an empty database. Import a backup from the UI:

1. In the old sheet's Apps Script project run `exportAllData`
   (`tools/appsscript/export.gs`) and download the JSON.
2. Open the new app → **Data → Import backup (JSON)** at the bottom of
   the page.
3. The importer validates and maps every sheet; rejects are reported in
   the error banner. In native mode the whole database is then written
   to SQLite in one queue flush.

The same import works in the browser preview and in the legacy-backend
mode. Nothing is written until the import succeeds.

---

## 6. Testing without a device

`tests/capacitor-sqlite.test.mjs` runs the bridge against a fake
`SQLiteDBConnection` implementing the documented plugin surface
(`execute`, `query`, `run`, `beginTransaction`, `commitTransaction`,
`rollbackTransaction`). It covers statement splitting, schema
application, hydration, transactional writes, rollback on failure and
queue coalescing. The plugin itself is only exercised on a device.

---

## 7. Not done yet

- iOS platform (`npx cap add ios`, needs macOS).
- PWA/offline shell for the browser.
- In-app export (the SQLite file is the backup today).
- Encryption at rest (`@capacitor-community/sqlite` supports it; the key
  UX belongs with accounts in Phase 3).

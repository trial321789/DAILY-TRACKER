# LifeOS Tracker

A personal life tracker (routine, health, food, notes, reminders,
countdowns, goals) that runs as a single HTML page against a Google
Apps Script backend and a Google Spreadsheet.

**Status: Phase 2 in progress.** Phase 0 stabilised the repo; Phase 1 added
the v1 SQLite schema, a Sheets→SQLite migration with rejects/parity
reporting, and a tested pure domain layer. Phase 2 rebuilt the UI
framework-free on top of a shared repository interface and wired
Capacitor SQLite for the Android app. The live Apps Script app is untouched.
Nothing has been pushed.

> The new product is in `src/` (web) and `android/` (Capacitor wrapper);
> the running legacy app is still `index.html` + `Code.js`.

---

## Repository layout

```
index.html            Live frontend: 8 tabs, all CSS + JS inline
Code.js               Apps Script backend: API, Sheets, Calendar
appsscript.json       Apps Script manifest (Asia/Kolkata)
.clasp.json           Bound script id (do not commit credentials)
.claspignore          Restricts clasp push to the 3 deployable files
changes.txt           FIND/REPLACE blocks consumed by apply_changes.py
apply_changes.py      Applies changes.txt, backs up, optionally commits/pushes
run.bat               Windows one-click: dry-run → apply → GitHub → clasp

src/core/             Product code (no dependencies)
  datetime.js         Canonical date/time layer (pure, tested)
src/data/             v1 storage layer
  schema.sql          SQLite DDL + derived views
  values.js           Defensive legacy cell coercion
  ids.js              Deterministic ids (legacy ids preserved)
  importers.js        Sheet rows → entities, with rejects/warnings
  tables.js           Column order + insert/delete order
  sqlite.js           node:sqlite writer, transactions, checks
  migrate.js          Import → write → validate → parity report
  export.js           SQLite → legacy bundle (backup/round trip)
  repository.js       Driver-agnostic data API used by the UI
  legacy-api.js       Transport for the existing Apps Script backend
  memory-repository.js  Synchronous cache used by the UI and native app
  capacitor-sqlite.js   Hydrate/write-through bridge to Capacitor SQLite
src/domain/           Pure business rules
  schedule.js         Alternate days + legacy week parity
  tracker.js          Completion %, grouped by head
  streak.js           70% threshold, 30-day window, overrides
  nutrition.js        Target/deficits/status bands
  burn.js             Workout + watch burn
  food.js             Meal slots + catalogue defaults
  notes.js            Status-prefix round-trip + progress
src/ui/               Phase 2 frontend (framework-free)
  index.html          Preview shell
  tokens.css          Design tokens from the live UI
  app.js              Store + router + delegated events
  store.js            Tiny observable store
  router.js           #tab/date hash routes
  format.js           Display formatting
  view-model.js       Read data → formatted view state
  render.js           View state → escaped HTML
  seed.json           First-launch data snapshot (personal, git-ignored)
  legacy-repository.js  Adapter over the live Apps Script backend
src/notifications.js  Local notification plan + native scheduler
android/              Capacitor Android project (generated)
capacitor.config.json Native shell config (appId, webDir: dist)
migration/            Git-ignored: real exports, lifeos.db, reports
tests/                Node built-in test runner
  datetime.test.mjs
  contract.test.mjs
  domain.test.mjs
  migrate.test.mjs
  repository.test.mjs
  repository-contract.test.mjs
  ui.test.mjs
  legacy.test.mjs
  capacitor-sqlite.test.mjs
  fixtures/export-sample.json
tools/
  check-contract.mjs  Static frontend↔backend API drift checker
  perf-baseline.mjs   Size / shape / throughput measurements
  migrate.mjs         Export bundle → SQLite CLI (--dry-run/--strict)
  serve.mjs           Zero-dependency static server for the UI preview
  build-web.mjs       Bundles src/ into dist/ for Capacitor (esbuild)
  appsscript/export.gs  One-off sheet exporter (paste, do not clasp push)
docs/                 See the index at the bottom
```

Ignored: `.backups/`, `.env`, `.clasprc.json`, `migration/`, `exports/`,
`node_modules/`, `dist/`.

---

## Requirements

- **Node ≥ 20** (tested on v24.21.0). `node --test` needs no install.
- **Python 3.10+** for `apply_changes.py` (tested on 3.13.3).
- **clasp** only if you intend to deploy the legacy Apps Script app.
- **npm install** only for the native/web build (Capacitor + esbuild).
- **JDK 21 + Android SDK 36** to build the APK (Android Studio is
  installed; Gradle 8.14.3 needs JDK 21, not the newer JBR bundled with it).

> On Windows, `npm.ps1` may be blocked by the PowerShell execution
> policy. Use `npm.cmd` or call `node` directly.

---

## Verify the repo

```powershell
node tools/check-contract.mjs   # frontend/backend actions agree
node --test                     # all tests
node tools/perf-baseline.mjs    # size + shape baseline
```

Expected contract output: `RESULT: PASS (0 errors, 2 warnings)` — the
warnings are intentional (see below).

`node --test` runs 109 tests: 17 for the date layer, 4 for the contract,
19 for the domain layer, 15 for migration/CLI, 15 for the repository,
23 for the UI core, 1 cross-adapter contract test, 7 for the legacy
backend adapter, and 8 for the Capacitor SQLite bridge.

---

## UI preview (Phase 2)

```powershell
node tools/serve.mjs
# demo data (fixture):   http://localhost:8787/src/ui/
# live backend:          http://localhost:8787/src/ui/?api=<web-app-url>
```

Framework-free shell with Routine, Health, Food, Notes, Reminders,
Countdown, Aims and Dashboard screens. The `?api=` URL is stored in
localStorage and can be cleared by the browser; without it the UI runs on
the fixture through an in-memory adapter. The SQLite repository is the
product data path; the legacy adapter keeps the new UI usable on real
data during the transition. See `docs/UI-ARCHITECTURE.md`.

### Native app (Capacitor SQLite)

```powershell
npm install
npm run build:web        # src/ -> dist/
npx cap sync android     # or: npm run cap:sync
npx cap open android     # or: npm run cap:open
```

On the device, SQLite is hydrated at boot and the UI runs on a synchronous
in-memory cache; writes are flushed back to SQLite in the background. A first
launch seeds the database from the bundled Google Sheet snapshot
(`src/ui/seed.json`), so there is nothing to upload; a backup can still be
imported from the app footer (**Data → Import backup**). Local notifications
are scheduled for reminders, countdowns, work days and the nightly check-in.
Every launch also checks the published `version.json` and offers a newer APK
in an in-app popup (`docs/CAPACITOR.md` §5c).

> **Personal data files — do not delete.** `src/ui/seed.json`, `exports/`
> and `migration/` hold the migrated Google Sheet snapshot the app seeds
> from. They are git-ignored (personal data, public repo) but must stay on
> this machine: without `seed.json` a fresh install starts with an empty app.
> The Google Sheet is the master copy if they ever need to be rebuilt.

Building the APK needs JDK 21 + Android SDK 36 (both available with Android
Studio installed); `android/gradlew assembleDebug` then produces
`android/app/build/outputs/apk/debug/app-debug.apk` (a local, git-ignored
build output). The ready-made APK is always at
`https://github.com/trial321789/DAILY-TRACKER/releases/latest/download/lifeos.apk`
and the app self-updates from it.
Full details, architecture and limitations: `docs/CAPACITOR.md`.

---

## Migrating real data (Phase 1)

One-time flow; all output stays local and `migration/` is git-ignored.

```powershell
# 1. Paste tools/appsscript/export.gs into the bound Apps Script project,
#    run exportAllData(), download the JSON it links, save it as:
#    migration/lifeos-export.json

# 2. Validate without writing
node tools/migrate.mjs --export migration/lifeos-export.json --dry-run

# 3. Write the database and the rejects report
node tools/migrate.mjs --export migration/lifeos-export.json `
  --out migration/lifeos.db `
  --rejects migration/rejects.csv `
  --report migration/report.json
```

The CLI prints row counts, date ranges, warnings, rejects, six
validation checks and a parity block (completion %, streak, nutrition
averages, notes progress) computed from the database via `src/domain/`.
Compare those numbers with the old dashboard before trusting the
migration. Re-running is idempotent.

`--strict` exits 2 if any row is rejected, so a cleaned-up sheet can be
required to import with zero rejects.

To go back out (backup, or keep using the old app during the transition),
`src/data/export.js` produces the same bundle shape from the database;
import → SQLite → export → import is lossless (tested).

Full contract and decisions: `docs/SCHEMA.md`.

---

## Changing the live app

The established workflow is unchanged:

1. Write `FIND:` / `REPLACE:` blocks into `changes.txt`.
2. `run.bat` (or `python apply_changes.py --dry-run` first).

`apply_changes.py` now:

- resolves `changes.txt`, `.backups/` and `FILE:` targets relative to
  **its own directory**, not the shell's working directory;
- accepts `--changes-file` and the `CHANGES_FILE` / `BACKUP_DIR`
  environment variables;
- exits non-zero if any block fails to match, so `run.bat` stops
  **before** `clasp push` instead of silently deploying a half-applied
  change;
- writes UTF-8 output so emoji progress lines cannot crash on a cp1252
  Windows console.

```powershell
python apply_changes.py --dry-run
python apply_changes.py                 # apply only
python apply_changes.py --push          # apply + commit + push to GitHub
python apply_changes.py --file index.html
python apply_changes.py --changes-file path\to\other.txt
```

`--push` needs a GitHub token. Copy `.env.example` to `.env` and fill in
`GITHUB_USERNAME` / `GITHUB_TOKEN`. `.env` is git-ignored.

The checked-in `changes.txt` describes edits that are **already applied**
to `index.html`, so `--dry-run` reports `NOT FOUND` and exits 1. That is
correct behaviour — it is a history file, not a pending queue. Replace
its contents with fresh blocks before running `run.bat`.

> **Phase 0 rule:** do not push to GitHub or clasp until the product
> branch is cut. The baseline is recoverable via the `v0-personal` tag.

---

## Deployment facts

| Item | Value |
|---|---|
| Frontend | `index.html` (GitHub Pages) and/or the APK WebView |
| Backend | Apps Script web app, `USER_DEPLOYING` / `ANYONE_ANONYMOUS` |
| Database | Google Spreadsheet bound to the script |
| Timezone | `Asia/Kolkata` |
| `clasp push` scope | `Code.js`, `index.html`, `appsscript.json` only |

The anonymous deployment is acceptable for a single-user personal app.
It is **not** acceptable for the product; Phase 3 replaces it with real
auth. The contract checker warns about it on every run on purpose.

---

## Known issues in the live app

These are documented, not fixed, so the live app stays stable. Where a
v1 decision resolves one, it is noted.

1. `ensure-today-column` is called by a UI button but has **no backend
   `case`** — the button always fails. Allow-listed in the contract
   checker.
2. UI advertises health targets 27/9/2/2/2; `saveMicroHabits()` hard-codes
   12/15/2/2/2. The UI and the stored data disagree. v1 keeps the
   historical per-day targets and seeds the product targets in
   `settings` (`docs/SCHEMA.md` §3).
3. `WORK_REPORT_OPTIONS` is duplicated in `Code.js` and `index.html`;
   same items, different order. The checker enforces set equality.
4. Calendar sync runs on every POST, including unrelated saves.
5. `new Date('dd-MMM-yyyy')` is used in ~150 places; it depends on the
   host engine's non-standard parser.
6. `save-calendar-items` clears and rewrites the whole sheet from client
   state — a stale client can wipe the list.
7. No service worker, no manifest, no IndexedDB: no offline mode.
8. `HEALTH_LOG` grows without bound.
9. AIMS joined COUNTDOWNS by title; renaming a countdown orphaned the
   aim. **Resolved in v1** by `aims.countdown_id`.

Full detail: `docs/DATA-INVENTORY.md` §6 and `docs/DATE-FORMATS.md` §4.

---

## Documentation index

| Document | Purpose |
|---|---|
| `docs/DATA-INVENTORY.md` | Every sheet, column, storage layer and data-quality issue. The migration input. |
| `docs/API-CONTRACT.md` | All 35 actions, request/response shapes, caching, failure modes. |
| `docs/DATE-FORMATS.md` | Accepted formats, legacy semantics to preserve, the 10 known date defects, migration mapping. |
| `docs/SCHEMA.md` | v1 SQLite tables, ids, invariants, rejects/warnings, migration runbook, deferred work. |
| `docs/UI-ARCHITECTURE.md` | Phase 2 frontend layers, routing/state, preview vs product, slice status. |
| `docs/CAPACITOR.md` | Native packaging: installed stack, hydrate/write-through data flow, build commands, requirements, import path. |
| `docs/PERFORMANCE-BASELINE.md` | Measured sizes/counts, where latency comes from, prioritised fixes, product budgets. |
| `docs/PRODUCT-ROADMAP.md` | Phase 1–7 plan, decision gates, pricing hypothesis, risks. |

---

## Phase 0 checklist

- [x] Git repo initialised, original state tagged `v0-personal`.
- [x] Change pipeline no longer uses a hardcoded absolute path.
- [x] Pipeline fails loudly and stops before deploy.
- [x] `src/core/datetime.js` — canonical, pure, 17 tests.
- [x] Contract checker + 4 tests, `WORK_REPORT_OPTIONS` guarded.
- [x] `.claspignore` prevents tooling files reaching Apps Script.
- [x] Data inventory, API contract, date spec, perf baseline, roadmap.
- [x] `package.json` scripts with zero dependencies.
- [x] No behaviour change to the live app; nothing pushed.

## Phase 1 checklist

- [x] v1 SQLite schema covering all 15 sheets + settings (`schema.sql`).
- [x] Legacy→v1 importers with deterministic ids; legacy ids preserved.
- [x] Unmatched rows written to `migration/rejects.csv`; warnings aggregated.
- [x] `aims.countdown_id` FK replaces the title join.
- [x] Domain layer ported exactly: schedule/week parity, completion, 70%
      streak, nutrition bands, burn rounding, food slots, note prefixes.
- [x] Migration CLI with `--dry-run`, `--strict`, `--report`, idempotent.
- [x] Validation checks + parity report computed from the database.
- [x] Repository data API (driver-agnostic) with settings, tasks,
      tracker, health, notes, food, nutrition, work, aims, calendar,
      time skips, streak, day/dashboard aggregates and export.
- [x] SQLite → legacy bundle export; import → export → import round-trips
      losslessly.
- [x] 68 tests passing, zero dependencies.
- [x] Live app unchanged; nothing pushed.

Next: Phase 2 — UI rebuild on top of the repository layer
(`docs/PRODUCT-ROADMAP.md` §3).

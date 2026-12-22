# Daily Tracker

A personal life tracker for Android: routine, health, workout, food,
notes, reminders, countdowns, aims and work planning. The UI is a
framework-free web app running in a Capacitor WebView, backed by SQLite
on the device. It also runs as a browser preview.

The current version is in `version.json` (also compiled into the APK).

## Features

- **Dashboard** - today card, month heat-map calendar, streaks, stats.
- **To Do** - the day's routine split into time sections, with status,
  actual times and shifting later tasks when one runs late.
- **Health** - water/break/custom sections with editable hour windows and
  intervals, range selection, per-day slot tracking.
- **Workout** - activity counters, phone step counter, workout tasks.
- **Food** - morning/lunch/evening/dinner cards, meal log, nutrition.
- **Notes** - five note types, statuses, 7-day review.
- **Reminders / Countdown / Aims** - calendar items, goals, deadlines.
- **Work** - daily report, week/month tables, editable month plan,
  CSV template download/upload, Excel/PDF report export.
- **Master** - folders for the To Do list, food catalogue and report
  names.
- **Notifications** - local reminders plus a full-screen popup (works
  with the app closed) with a stick-man screen, single tone, dismiss and
  "remind me later" (quick options or an exact time).
- **Home-screen widget** - quick notes per type, with counts, a full list
  per category, edit/delete and voice entry.
- **Voice to text** (English / Tamil) that turns speech into a reminder.
- **Profile, themes, accents**, onboarding, backup/restore (local, share,
  cloud seam), in-app self-update.
- **Installable PWA** - the web build has a manifest and an offline
  service worker (the native app never registers it).

## Layout

```
src/                  The product (no dependencies)
  core/               Date/time layer (pure, tested)
  domain/             Business rules (schedule, streaks, nutrition, voice, CSV...)
  data/               SQLite schema, importers, repository, memory + Capacitor adapters
  ui/                 View model, renderers, app shell, styles
  notifications.js    Reminder plan, native scheduling, cleanup
  updater.js          Self-update (version check + download progress)
  voice.js steps.js files.js backup.js cloud.js profile.js google-auth.js
android/              Capacitor Android project (+ native plugins in app/src/main/java)
tests/                node:test suite (no npm dependencies)
tools/                build, serve, migrate, contract check, release script
docs/                 Architecture and reference documents
legacy/               The old Google Apps Script app (not used by the product)
```

## Requirements

- Node >= 20 (tested on v24)
- JDK 21 and the Android SDK to build the APK
- `npm install` only for the native/web build (Capacitor + esbuild)

## Commands

```powershell
node --test                 # all tests
node tools/serve.mjs        # browser preview at http://localhost:8787/src/ui/
npm run build:web           # bundle src/ into dist/
npx cap sync android        # copy dist/ into the Android project
.\android\gradlew.bat assembleDebug   # build the APK
powershell -File tools/release.ps1 -Message "..."   # bump, build, push, publish
```

`node tools/check-contract.mjs` still checks the legacy backend against
its frontend; `node tools/migrate.mjs` migrates a Google Sheet export.

## Data

Everything is stored locally in SQLite. A backup is written to
Downloads whenever the app closes (and can be shared or restored), and a
Google Drive sync seam exists for when an OAuth client is configured.
Backups are not encrypted - keep them private.

## Docs

| Document | Purpose |
|---|---|
| `docs/UI-ARCHITECTURE.md` | Frontend layers, routing/state, preview vs product |
| `docs/CAPACITOR.md` | Native packaging, data flow, widgets, notifications, update |
| `docs/SCHEMA.md` | SQLite tables, ids, invariants, migration runbook |
| `docs/API-CONTRACT.md` | Legacy Apps Script actions (historical) |
| `docs/DATE-FORMATS.md` | Date formats and legacy semantics |
| `docs/DATA-INVENTORY.md` | Legacy sheets and data-quality issues |
| `docs/PERFORMANCE-BASELINE.md` | Measured sizes and budgets |
| `docs/PRODUCT-ROADMAP.md` | Phase plan and decisions |
| `docs/RELEASE.md` | Release checklist |

## Legacy app

The original single-page Apps Script tracker (`index.html` + `Code.js`)
and its deploy pipeline live in `legacy/` with their own README. They
are not part of the product.

# v1 Schema — LifeOS Tracker

> The SQLite database that replaces the Google Spreadsheet.
> DDL: `src/data/schema.sql` · Importers: `src/data/importers.js` ·
> Migration: `src/data/migrate.js` + `tools/migrate.mjs`.
>
> Phase 1 status: **implemented and tested**. A real spreadsheet export
> round-trips into SQLite with zero foreign-key violations and matching
> dashboard numbers, and SQLite exports back to the legacy bundle.
> The on-device repository driver (Capacitor SQLite) is the remaining
> Phase 1→2 bridge and is *not* part of this document.

---

## 1. Conventions

| Kind | Representation | Example |
|---|---|---|
| Calendar date | `TEXT` `YYYY-MM-DD` | `2026-12-10` |
| Clock time | `TEXT` `HH:mm` 24h | `18:30` |
| Audit stamp | `TEXT` ISO-8601 UTC | `2026-12-10T12:00:00.000Z` |
| Boolean | `INTEGER` 0/1 | `1` |
| Counts / calories | `INTEGER` or `REAL` | `2300`, `20.5` |

- Legacy display forms are **derived**, never stored: `dd-MMM-yyyy`
  (`10-Dec-2026`) and dot-time (`18.30`) come from
  `src/core/datetime.js`.
- Every table that can be edited has `created_at` and `updated_at`.
  Phase 1 deletes are hard deletes. Phase 3 adds `deleted_at` tombstones
  and a sync outbox; the current columns are chosen so that is an
  `ALTER TABLE`, not a rewrite.
- All writes during migration are `INSERT OR REPLACE` inside one
  transaction, so a re-run updates instead of duplicating.

### Why SQLite

One file per user, trivially backed up/exported, works offline, and is
the native storage for both Capacitor (Android/iOS) and the browser
(OPFS via wa-sqlite). No server is required for a non-syncing user.
Node's built-in `node:sqlite` is used for the CLI and tests, so the tool
has **zero npm dependencies**.

---

## 2. Sheet → table map

| Legacy sheet | v1 table | Notes |
|---|---|---|
| `MASTER DATA` | `tasks` | One row per task; archived tasks recovered from the tracker |
| `MASTER TRACKER` | `tracker_entries` | Un-transposed: one row per task per day |
| `MASTER TRACKER` `📊 ABANDONED REASON` row | `day_abandons` | Reason lifted out of the grid |
| `WORK PLAN VS ACTUAL` | `work_days` | One row per date |
| `FOOD_CALORIES_DB` | `foods` | Catalogue |
| `FOOD_LOG` | `food_entries` | One row per logged meal |
| `NUTRITION_SUMMARY` | `nutrition_days` | Stored history; recomputed by `src/domain/nutrition.js` |
| `HEALTH_HABITS` | `health_days` | Includes per-day targets (legacy behaviour) |
| `HEALTH_LOG` | `health_events` | Append-only habit events |
| `EVERYDAY_NOTES` | `note_items` | Newline+prefix cell → one row per item |
| `CALENDAR_ITEMS` | `calendar_items` | Legacy id preserved |
| `COUNTDOWNS` | `countdowns` | Legacy id preserved |
| `AIMS` | `aims` | `countdown_id` resolved from the title join |
| `AIM_ENTRIES` | `aim_entries` | Legacy id preserved |
| `STREAK_LOG` | `streak_overrides` | Manual YES/NO per day |
| `TIME_SKIPS` | `time_skips` | Skipped windows |
| *(hard-coded UI values)* | `settings` | Targets, timezone, schema version |

`PRAGMA foreign_keys = ON` is enforced on every connection.

---

## 3. Tables

### `tasks`

The routine catalogue. `id` is the legacy slug (lowercase, spaces →
dashes) and is the public identifier everywhere else; two tasks that
would collide get a `-2` suffix.

| Column | Type | Meaning |
|---|---|---|
| `id` | TEXT PK | slug, e.g. `wake-up` |
| `area` | TEXT | display name |
| `head` | TEXT | grouping bucket (`Morning`, `Work`, …) |
| `sub_category` | TEXT | legacy sub-category |
| `planned_time` | TEXT | free text, e.g. `05:30 – 06:15` |
| `alternate_days` | TEXT | `MON,WED` / `WeekA` / `MON|WeekA` / `''` |
| `reference` | TEXT | URL shown as a link |
| `burn_calories` | REAL | `MASTER DATA` column F |
| `archived` | INTEGER | 1 when recovered from the 🗄️ zone |
| `sort_order` | INTEGER | display order |

### `tracker_entries`

The core fact table. One row per task per date; blanks are not stored
unless some other column (plan/actual/reason) has content.

| Column | Meaning |
|---|---|
| `id` | `tr_<task_id>_<date>` |
| `task_id` | FK → `tasks.id` |
| `date` | `YYYY-MM-DD` |
| `status` | `YES` / `NO` / `PARTIAL` / `''` |
| `planned_time`, `actual_time`, `reason` | per-day text |
| `UNIQUE(task_id, date)` | prevents double-counting |

Views `v_day_completion` and `v_day_completion_pct` encode the dashboard
definition once: blanks excluded from the denominator,
`ROUND(yes * 100 / total)`.

### `day_abandons`

`date` PK, `reason`, `at`. The legacy backend also set every task's
status to `NO`; the import keeps those statuses, and the domain layer
uses this table for the "day abandoned" banner and reason display.

### `work_days`

| Column | Meaning |
|---|---|
| `id` | `wd_<date>` |
| `date` | UNIQUE |
| `day_name` | stored name, else derived from the date |
| `planned_report`, `actual_report`, `additional_report` | report types |
| `planned_occurrence`, `actual_occurrence` | **text**, because legacy allows `2`, `2x`, `1 hr` |
| `notes` | free text |
| `skipped` | 0/1 |

The absolute sheet row number is deliberately gone. It was the
`rowIdx` handle used by `workPlanSave`, and it silently pointed at the
wrong row after any insert/delete.

### `foods` / `food_entries` / `nutrition_days`

- `foods.name` is the PK because the legacy catalogue is keyed by name.
  `meal_types` stays comma-separated for compatibility with
  `getFoodDefaults`.
- `food_entries` keeps both the flat meal shape (`main`, `kolambu`,
  `side1`, `side2`) and a `slot` tag. `id` is `fe_<date>_<position>`.
- `nutrition_days` stores the historic totals *and* is recomputed by the
  domain layer. The import reports drift (`nutrition_matches_food_log`)
  as information, not as an error: the legacy save path deleted and
  rewrote a day's food rows, so old rows legitimately differ.

  **Legacy quirk to be aware of:** `saveMicroHabits` passed
  `workoutBurn + watchBurn` into `updateNutritionSummary`, which stored
  that sum in `Workout Burn` and kept the previous `Watch Burn` cell.
  Historically, watch burn may therefore be folded into
  `workout_burn` rather than `watch_burn`. The import preserves the
  ledger exactly as stored and the parity report prints the two columns
  separately; new writes use the clean split in
  `src/domain/nutrition.js` (`workout` from tasks, `watch` from steps).

### `health_days` / `health_events`

`health_days` stores the **per-day targets** the sheet stored
(`water_target`, `break_target`, …), defaulting to the historical
`12/15/2/2/2` when a cell is blank. This preserves history even though
the UI advertises `27/9`.

`health_events` is the append-only log (`WATER`, `BREAK`, `HAIR`, `FACE`,
`TEETH`) that used to be `HEALTH_LOG`. It is indexed by `(date, type)` so
the log can be summarised without a full scan.

### `note_items`

Each category cell was newline-separated text with a status glyph.
v1 stores one row per item:

| Legacy line | `status` |
|---|---|
| `✓ …` | `done` |
| `✕ …` | `pending` |
| `⊘ …` | `ignored` |
| anything else | `''` (neutral) |

`id` is `nt_<date>_<category>_<position>`, `UNIQUE(date, category,
position)`. `src/domain/notes.js` is the only module that knows the
glyphs, and it round-trips them exactly for export/legacy interop.
Ignored items are excluded from the notes progress denominator, matching
the current UI.

### `calendar_items`

Legacy id, type, date, time, recurrence month/day, title, notes,
`remind_min`, `status`, `last_year`, `event_id`. Dates that were stored
as literal `'01-Oct-2026` text lose the apostrophe. Unparseable dates
are imported with `date = ''` and a warning, because a birthday item can
legitimately have no fixed date and only a month/day recurrence.

### `countdowns` / `aims` / `aim_entries`

This is the one place the schema improves on the sheet:
`aims.countdown_id` is a real FK. The import resolves the legacy
title-match **once**, then nothing depends on the countdown title.
Renaming a countdown can no longer orphan an aim. `aim_entries` that
reference a missing aim are rejected to `rejects.csv`, with the failing
`aim_id` preserved, instead of disappearing.

### `streak_overrides` / `time_skips`

Straight ports: manual `YES`/`NO` per date, and skipped time windows
with canonical `HH:mm` bounds.

### `settings`

Key/value, seeded with:

| Key | Value | Why |
|---|---|---|
| `schema_version` | `1` | migration guard |
| `week.mode` | `legacy` | legacy week parity |
| `nutrition.target_calories` | `2300` | matches `updateNutritionSummary` |
| `health.water_target` | `27` | **UI/product** default |
| `health.break_target` | `9` | **UI/product** default |
| `health.hair_target` / `face` / `teeth` | `2` | unchanged |
| `timezone` | export timezone, else `Asia/Kolkata` | |
| `migration.*` | source, export time, import time | provenance |

> **Decision recorded:** the live UI shows water 27 / break 9 while
> `saveMicroHabits` stores and hard-codes 12 / 15. v1 seeds the
> **product** targets (27/9) in `settings`, keeps each historical day's
> stored targets in `health_days`, and flags the mismatch as a warning
> during import. Historical data is never rewritten; new days use the
> product targets.

---

## 4. Identifier scheme

Deterministic, human-readable, and stable across re-imports:

| Entity | Pattern | Example |
|---|---|---|
| Task | legacy slug | `wake-up` |
| Tracker entry | `tr_<task>_<date>` | `tr_wake-up_2026-12-10` |
| Work day | `wd_<date>` | `wd_2026-10-01` |
| Food entry | `fe_<date>_<position>` | `fe_2026-10-01_0` |
| Health event | `he_<at>_<row>` | `he_2026-12-10T10-00-00-000Z_2` |
| Note item | `nt_<date>_<category>_<pos>` | `nt_2026-12-10_positive_0` |
| Calendar / countdown / aim / aim entry | **legacy id** | `cal_1`, `c1`, `a1`, `ae1` |

Legacy ids are preserved verbatim because Google Calendar event links
(`event_id`) and the old backend reference them.

---

## 5. Invariants checked after every migration

`validateDatabase()` fails the run if any of these regress:

1. `PRAGMA foreign_key_check` returns no rows.
2. Every `tracker_entries.task_id` resolves to a task.
3. Every `aim_entries.aim_id` resolves to an aim.
4. Every non-null `aims.countdown_id` resolves to a countdown.
5. Every `tracker_entries.date` matches `YYYY-MM-DD`.
6. No duplicate `(task_id, date)` in `tracker_entries`.

One check is informational by design:

7. `nutrition_days.food_consumed` vs `SUM(food_entries.calories)` per
   day — drift is reported with a count and never fails the migration.

After writing, `buildParityReport()` recomputes from the database using
`src/domain/*` and prints:

- days with tracker data,
- total `YES`/`total` completion percentage,
- current / longest / total streak in the 30-day window,
- average food calories and average burn,
- notes done/total.

These are the numbers to compare against the old dashboard in the
5-point parity check (`docs/DATE-FORMATS.md` §5).

---

## 6. Rejects and warnings

Rejects are rows that could not be represented without guessing. They
are written to `migration/rejects.csv` with the original cell value:

```
sheet,row,column,value,reason
WORK PLAN VS ACTUAL,4,A,31-Feb-2026,unparseable date
AIM_ENTRIES,4,B,missing,unknown aim_id
```

Warnings are aggregated by code with up to five samples:

| Code | Meaning |
|---|---|
| `tracker-task-not-in-master` | archived/orphan task recovered from the tracker |
| `tracker-unknown-status` | status outside `YES`/`NO`/`PARTIAL` (kept as-is) |
| `tracker-bad-date-header` | date column header could not be parsed (column ignored) |
| `tracker-duplicate-entry` | duplicate task/date (first wins) |
| `tracker-unknown-row-type` | unknown Type cell (row skipped) |
| `work-duplicate-date` | duplicate work date (first wins) |
| `food-duplicate-name` | duplicate food (last wins, matching the sheet) |
| `notes-duplicate-date` | duplicate notes date (first wins) |
| `calendar-bad-date` | calendar date unparseable (imported with empty date) |
| `countdown-duplicate-title` | aims link to the first matching countdown |
| `health-target-mismatch` | historical health targets differ from product defaults |
| `duplicate-task-area` | duplicate task name in `MASTER DATA` (first wins) |

`--strict` turns *any* reject into exit code 2, so CI can demand a clean
export once the source sheet is cleaned up.

---

## 7. Running the migration

### 7.1 Export from the live sheet

1. Open the Apps Script project bound to the spreadsheet.
2. File → New → Script, name it `export`, paste
   `tools/appsscript/export.gs`.
3. Run `exportAllData`, authorise Drive.
4. Open the execution log and download the JSON file it links.
5. **Do not `clasp push`** this file; it is a one-off tool.

Format details:

- every sheet is exported with its header row (`.meta.counts` lists row
  counts per sheet, including missing sheets as 0);
- `Date` cells → `dd-MMM-yyyy` in the script timezone;
- audit headers (`SavedAt`, `At`, `CreatedAt`, `UpdatedAt`,
  `Timestamp`) → ISO-8601;
- `Time`/`FromTime`/`ToTime` → legacy `HH.mm`;
- leading-apostrophe dates lose the apostrophe.

### 7.2 Import into SQLite

```powershell
# validate without writing anything
node tools/migrate.mjs --export migration/lifeos-export.json --dry-run

# write the database + rejects.csv + full JSON report
node tools/migrate.mjs --export migration/lifeos-export.json `
  --out migration/lifeos.db `
  --rejects migration/rejects.csv `
  --report migration/report.json

# fail if the sheet still contains unparseable rows
node tools/migrate.mjs --export migration/lifeos-export.json --strict
```

`migration/` is git-ignored: a real export contains personal data and
must never be committed.

Exit codes: `0` pass · `1` invalid input / write error / validation
failure · `2` `--strict` with rejects.

### 7.3 Verify

The CLI prints imported row counts, database counts, date ranges,
warnings, rejects, every validation check, and the parity block. Confirm:

- `foreign_keys`, `tracker_*`, `aim_*` all show ✓;
- date ranges cover the full history;
- the parity completion/streak match the old dashboard;
- rejects are only rows you know are junk (or fix the sheet and re-run).

The 30-day streak window is anchored on the **export day** in the
spreadsheet timezone (from `meta.exportedAt` + `meta.timeZone`), not on
the newest data row. That is what the old dashboard showed at export
time; running the migration a week later still reproduces it.

Migration is idempotent: re-running against the same export yields the
same counts and parity (`tests/migrate.test.mjs` asserts this).

### 7.4 Back out again (backup / keep using the old app)

`src/data/export.js` is the exact inverse of the importer:

```js
import { openDatabase } from './src/data/sqlite.js';
import { exportJSON } from './src/data/export.js';

const db = openDatabase('migration/lifeos.db');
console.log(exportJSON(db, { exportedAt: new Date().toISOString() }));
```

It produces the same bundle shape as `export.gs`, so the result can be
re-imported (tested: import → SQLite → export → import is lossless) or
fed back into the old Apps Script app during the transition. `migration/`
stays git-ignored because a real export contains personal data.

---

## 8. Test coverage

| File | Covers |
|---|---|
| `tests/domain.test.mjs` | schedule visibility, week parity, completion, 70% streak, nutrition bands, burn rounding, note round-trip, food slots |
| `tests/migrate.test.mjs` | fixture import counts, rejects, warnings, archived tasks, tracker extras, abandons, 2-digit years, apostrophe dates, aims FK, notes prefixes, DB validation, idempotency, export-day streak anchor, export round trip, CLI dry-run |
| `tests/repository.test.mjs` | settings, task archive filter, day join/completion, entry upsert/delete, abandon day, health defaults, notes replace/progress, food totals + nutrition recompute, work day by date, aims FK, streak overrides, day/dashboard aggregates, export |

Fixture: `tests/fixtures/export-sample.json` — deliberately contains
`1-Oct-26`, an invalid `31-Feb-2026`, an apostrophe date, ISO stamps, an
archived task, an orphan aim entry, a summary row and an abandon row.

---

## 9. Deliberately deferred

| Concern | Phase | Why now is too early |
|---|---|---|
| `deleted_at` tombstones + sync outbox | 3 | Only needed when two devices can diverge |
| Server-side RLS / user ownership | 3 | Local-only users have no server row |
| Full-text search indexes | 2 | Add when the UI has a search box |
| Migrations beyond v1 | 2+ | `schema_migrations` is in place; no v2 yet |
| Encryption at rest | 4 | Key management belongs with accounts |
| Derived-cache invalidation | 2 | Domain functions are pure; recompute is cheap |

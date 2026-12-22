# Data Inventory — LifeOS Tracker v0

> Snapshot of every place the current (pre-product) app stores state.
> Source files: `Code.js`, `index.html`, `appsscript.json`.
> Purpose: make Phase 1 migration mechanical instead of archaeological.

---

## 1. Storage layers

| Layer | What lives there | Lifetime |
|---|---|---|
| **Google Spreadsheet** (bound to the Apps Script project) | All durable data: 13 sheets | Permanent |
| **Google Calendar** | 4 calendars: reminders, routine, health, wishes | Events recreated by triggers |
| **Apps Script `CacheService`** | `lifeos_load_<DMY>` (60 s), `dash_v2_<period>_<DMY>` (300 s) | Ephemeral |
| **Browser `localStorage`** | drafts + last server payload + UI meta | Until cleared |
| **Browser `sessionStorage`** | `lifeos_cold_start` flag (cache busting) | Until app closes |

### localStorage keys (from `index.html`)

| Key | Content |
|---|---|
| `lifeos_draft_tracker_<ISO date>` | `{ selections, health, food, notes, savedAt }` |
| `lifeos_cache_load_<ISO date>` | last successful `load` response |
| `lifeos_meta` | `{ collapsed, collapsedFood, activeTab, notesIndex, ... }` |
| `lifeos_draft_notes_<ISO date>` | `{ notes, savedAt }` |
| `lifeos_draft_rem_<ISO date>` | `{ reminders, savedAt }` |
| `lifeos_draft_cal_<ISO date>` | `{ calendarItems, savedAt }` |
| `lifeos_notes_hist` | cached notes history |
| `lifeos_cold_start` (session) | cold-start marker for `?v=` cache busting |

### Apps Script timezone

`appsscript.json` → `Asia/Kolkata`. Every `Utilities.formatDate` uses the
script zone. This matters for "today", week parity, and calendar slots.

---

## 2. Sheet summary

| Sheet | Key / identity | Rows are | Written by |
|---|---|---|---|
| `MASTER DATA` | `Area` (task name, slug id) | one task definition | user (manual) |
| `MASTER TRACKER` | `Area` + `Type` + date column | 4 rows per task × date columns | `saveTrackerForDate`, `abandonDay`, `reconcileTrackerSheet`, `applyTimeSkip` |
| `WORK PLAN VS ACTUAL` | absolute sheet row (`rowIdx`) | one work day | `workActualSave`, `workAdditional*`, `workNotesSave` |
| `FOOD_CALORIES_DB` | food `name` | one food | user (manual) |
| `FOOD_LOG` | date + meal + slot | one meal entry | `saveFoodLogForDate` (delete + rewrite per date) |
| `NUTRITION_SUMMARY` | date | one day | `updateNutritionSummary` |
| `HEALTH_HABITS` | date | one day | `saveMicroHabits` |
| `HEALTH_LOG` | append-only | one habit event | `saveMicroHabits` |
| `EVERYDAY_NOTES` | date | one day | `saveNotes` (whole row overwrite) |
| `CALENDAR_ITEMS` | `id` | one reminder/birthday/anniversary | `saveCalendarItems` (clears + rewrites all rows) |
| `COUNTDOWNS` | `id` (`c…`) | one deadline | `countdownSave/Delete/Status` |
| `AIMS` | `id` | one aim | `aimSave/Delete` |
| `AIM_ENTRIES` | `id` | one aim note/step | `aimEntryAdd/Update/Delete` |
| `STREAK_LOG` | date | manual override for one day | `streakToggle` |
| `TIME_SKIPS` | `id` (`s…`) | one skipped time window | `timeSkipSave/Delete` |

All column numbers below are **1-based**, matching Sheets.

---

## 3. Per-sheet detail

### 3.1 `MASTER DATA` (task definitions)

No header is created by code; the sheet is user-managed. Code reads by index:

| Col | Field | Type | Notes |
|---|---|---|---|
| A | `Head` | text | grouping/summary bucket |
| B | `Sub Category` | text | optional |
| C | `Area` | text | **task name**; slug = lowercase, spaces→`-` |
| D | `Planned Time` | text | `"05:30 – 06:15"`, `"5.30 AM - 6.15 AM"` |
| E | `Alternate Days` | text | `MON,WED` · `WeekA` · `WeekB` · `MON\|WeekA` |
| F | *(unused)* | — | not read |
| G | `Reference` | URL | shown as ▶ button in Routine |

Visibility rules (`checkAlternateDay`):

- Comma list of day names (`SUN..SAT`).
- `WeekA` / `WeekB` filters using `getWeekNumberForDate()`.
- `days|WeekA` combines both.
- Empty = every day.

`getTasksForDate()` computes visibility with `new Date(dateString)`
(`dd-MMM-yyyy`), which is host-parser-dependent — see DATE-FORMATS.md.

### 3.2 `MASTER TRACKER` (transposed tracker)

| Col | Field |
|---|---|
| A | `Head` (archived rows start with `🗄️ `) |
| B | `Sub Category` |
| C | `Area` |
| D | `Type` ∈ `STATUS`, `PLAN`, `ACTUAL`, `REASON` |
| E | `Alternate Days` |
| F… | **date columns**, header = `dd-MMM-yyyy` |

Layout:

- Each task owns **4 consecutive rows**, one per `Type` (STATUS then PLAN/ACTUAL/REASON).
- Date columns are **newest-first**: `insertColumnAfter(5)` inserts at F and pushes older dates right.
- Status cells: `YES` / `NO` / `PARTIAL`.
- A `📊 SUMMARY` block at the bottom stores TOTAL YES/NO/PARTIAL and COMPLETION RATE per date column.
- A `📊 ABANDONED REASON` block stores per-date abandon reasons.
- After 3 blank rows: `🗄️  INACTIVE / ARCHIVED TASKS` zone with archived rows (date data preserved).
- `reconcileTrackerSheet()` matches by `Area` then fuzzy similarity ≥ 0.65, updates Head/Sub/AlternateDays, and archives removed tasks.
- `saveTrackerForDate()` **clears the entire date column** (`clearContent().clearFormat()`) and rewrites submissions. Any column data not supplied by the frontend is lost.

### 3.3 `WORK PLAN VS ACTUAL`

| Col | Field | Notes |
|---|---|---|
| A | `Date` | accepts `1-Oct-26` and `01-Oct-2026` |
| B | `DAY` | day name |
| C | `Planned Report` | one of `WORK_REPORT_OPTIONS` |
| D | `Planned Occurrence` | number/text |
| E | `Actual Report` | dropdown value |
| F | `Actual Occurrence` | number/text |
| G | `ADDITIONAL REPORT` | multi-line text |
| H | `NOTES` | multi-line text |
| I | `Skip` | `YES` / blank |

- The API identifies rows by **absolute sheet row number** (`rowIdx`). Inserting,
  sorting or deleting rows breaks any in-flight client state.
- `workPlanLoad(year, month)` filters in JS by parsed month/year.
- `WORK_REPORT_OPTIONS` is duplicated in `Code.js` and `index.html`; the
  contract checker compares them.

### 3.4 `FOOD_CALORIES_DB`

| Col | Field | Notes |
|---|---|---|
| A | `mealType` | comma-separated meal names |
| B | `name` | unique food name |
| C | `category` | `Main` · `Gravy` · `Side` |
| D | `subCategory` | `Kolambu` · `Side1` · `Side2` |
| E | *(unused)* | not read by code |
| F | `calories` | per default qty |
| G | `protein` | grams |
| H | `defaultQty` | number |
| I | `isDefault` | `YES` → auto-selected |

### 3.5 `FOOD_LOG`

Header created by code:

```
Date, Meal, Slot, Main Food, Main Qty, Kolambu, Kolambu Qty,
Side 1, Side 1 Qty, Side 2, Side 2 Qty, Time, Calories, Protein
```

- One row per meal entry; `Main Food` is required.
- `saveFoodLogForDate()` deletes every row for the date, then appends the new set.
- Sorted date-descending after each save.
- Totals feed `NUTRITION_SUMMARY`.

### 3.6 `NUTRITION_SUMMARY`

```
Date, Target, Food Consumed, Food Deficit, Workout Burn,
Total Deficit, Status, Watch Burn
```

- `Target` is hard-coded to **2300**.
- `Food Deficit = 2300 - Food Consumed`.
- `Total Deficit = Food Deficit + Workout Burn + Watch Burn`.
- Status thresholds: `>= 500` ON TRACK, `> 0` NEED MORE, else HIGH DEFICIT NEEDED.
- New rows are inserted at row 2 (newest first).
- `Watch Burn` = `steps × 0.04` only (cycling/skipping currently disabled).

### 3.7 `HEALTH_HABITS`

```
Date, WaterCount, BreakCount, HairCount, FaceCount, TeethCount,
WaterTarget, BreakTarget, HairTarget, FaceTarget, TeethTarget, SavedAt,
CyclingM, CyclingE, Skipping, Steps
```

- `saveMicroHabits()` **hard-codes targets** to 12 / 15 / 2 / 2 / 2,
  ignoring any targets sent by the UI.
- The UI (`HEALTH_CARDS`) advertises water target **27** and break target **9**.
  This mismatch is real and must be resolved in Phase 1.
- `HEALTH_LOG` receives one row per logged time (or one row with the count).

### 3.8 `HEALTH_LOG`

```
Timestamp, Date, Type, Value, Source
```

- Append-only event log (`WATER`, `BREAK`, `HAIR`, `FACE`, `TEETH`).
- Never pruned → grows unbounded.
- Used for the detailed timeline, not for totals.

### 3.9 `EVERYDAY_NOTES`

```
Date, Positive, Improve, Common, Learned, Office, SavedAt
```

- Each category cell is newline-separated text with status prefixes:
  `✓ ` done · `✕ ` pending · `⊘ ` ignored · no prefix = neutral.
- `saveNotes()` replaces the whole row for the date.
- `getNotesHistory(7)` returns the **last 7 rows that have a date**, not the
  last 7 calendar days.
- Item IDs are regenerated on every read (`'n' + Date.now() + '_' + idx`),
  so they cannot be used as stable keys.
- `Office` was added later by an in-place migration.

### 3.10 `CALENDAR_ITEMS`

```
ID, Type, Date, Time, Month, Day, Title, Notes,
RemindMin, Status, LastYear, EventId, UpdatedAt
```

- `Type` ∈ `birthday` · `anniversary` · `reminder`.
- `Date` is stored with a leading apostrophe (`"'01-Oct-2026"`) to force text.
- `Month`/`Day` drive yearly recurrence for wishes.
- `RemindMin` lead time; `Status` may be `skipped`; `LastYear` tracks "wished in".
- `EventId` links to the Google Calendar event.
- `saveCalendarItems()` **clears all rows and rewrites them** from the frontend
  payload. A stale/empty client state can wipe the calendar list.
- Countdown reminders are also mirrored here with IDs prefixed `cdrem_`.

### 3.11 `COUNTDOWNS`

```
ID, Emoji, Title, Deadline, Notes, Status, CreatedAt, UpdatedAt
```

- Used by the Countdown tab and by Aims (joined by **title**).
- `countdownSyncAllReminders()` creates/refreshes calendar slots.

### 3.12 `AIMS` + `AIM_ENTRIES`

`AIMS`: `ID, Emoji, Title, Notes, StartDate, CreatedAt`

`AIM_ENTRIES`: `ID, AimID, Date, Type, Text, CreatedAt`

- Aim deadlines are **not stored on `AIMS`**; `aimLoad()` joins
  `COUNTDOWNS` by matching `Title`. Renaming a countdown breaks the link.

### 3.13 `STREAK_LOG`

```
Date, Manual, At
```

- `Manual` = `YES` / `NO`; blank means derived.
- Derived day = ON when tracker completion for that day is `>= 70%`.
- `streakLoad()` evaluates a rolling 30-day window; heatmap also 30 days.

### 3.14 `TIME_SKIPS`

```
ID, Date, FromTime, ToTime, Title, Notes, CreatedAt
```

- Date stored with leading apostrophe.
- `applyTimeSkip()` marks overlapping `CALENDAR_ITEMS` reminders `skipped`,
  renames their Google Calendar events to `[SKIPPED] …`, and marks routine
  tasks skipped too.
- `removeTimeSkip()` restores them.

---

## 4. Google Calendar objects

| Calendar | Purpose | Naming |
|---|---|---|
| `LifeOS` | 5-slot reminders for birthdays, anniversaries, countdowns | `<emoji> <slot label>: <title>` |
| `LifeOS Routine` | one event per planned routine task | task `Area` |
| `LifeOS Health` | recurring health habit blocks | habit name |
| `LifeOS Wishes` | wish/birthday events | title |

5-slot schedule (`SLOT_DEFS`): 2 days before 09.15, 1 day before 09.15,
day-of 07.05, 10.15, 15.15 (Asia/Kolkata).

Triggers (installed manually):

- `cleanAllPastEvents` every 15 minutes.
- `reminderSyncAll` daily at 02:00.

---

## 5. Derived values (not stored)

| Value | Computed from | Where |
|---|---|---|
| Day completion % | MASTER TRACKER STATUS cells | dashboard, streak, header |
| Workout burn | planned time × burn table | `computeBurnFromSubs` |
| Watch burn | steps × 0.04 | `computeWatchBurn` |
| Nutrition status | target 2300 vs food/burn | `updateNutritionSummary` |
| Week A/B | legacy week number parity | `getWeekNumberForDate` |
| Routine visibility | MASTER DATA alternate-day rule | `checkAlternateDay` |
| Notes history | last 7 dated rows | `getNotesHistory` |
| Health totals | `HEALTH_HABITS` counts | dashboard |

---

## 6. Known data-quality issues (Phase 1 must decide)

1. **Mixed date encodings** — real Dates, ISO datetimes, `dd-MMM-yyyy`,
   `dd-MMM-yy`, apostrophe-prefixed strings, dot times, Sheets time fractions.
2. **No stable IDs** for notes and health events; IDs are regenerated.
3. **Whole-entity rewrites** (`CALENDAR_ITEMS` clear-all, notes row replace,
   food date replace, tracker column clear) → last writer wins, easy data loss.
4. **Positional coupling** — `rowIdx` in `WORK PLAN VS ACTUAL`; 4-row blocks
   in `MASTER TRACKER`; summary/abandon/archive zones.
5. **Transposed tracker** — cheap for humans, expensive for queries.
6. **Unbounded `HEALTH_LOG`** and no retention policy.
7. **Target mismatch** — UI water 27 / break 9 vs backend 12 / 15.
8. **Title-based joins** — Aims ↔ Countdowns.
9. **No `updated_at` / tombstones** on most entities → sync conflicts later.
10. **Notes history is row-based**, not date-based.
11. **Timezone fixed to Asia/Kolkata** for all users.
12. **Anonymous endpoint** — anyone with the URL can read/write.

---

## 7. Phase 1 export checklist

When moving to the product database, capture:

- [ ] All 13 sheets as JSON with **header names + raw values + types**.
- [ ] Row counts per sheet and per date column.
- [ ] `CALENDAR_ITEMS` including `EventId` and `LastYear`.
- [ ] `COUNTDOWNS` + `AIMS` so title joins can be converted to real FKs.
- [ ] `HEALTH_LOG` event stream.
- [ ] Snapshot timestamp + script timezone.
- [ ] Verify: totals, streak values, dashboard numbers before/after import.

> Real exports contain personal data. Keep them in `migration/` (git-ignored)
> and never commit them.

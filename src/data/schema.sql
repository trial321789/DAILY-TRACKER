-- LifeOS v1 schema (SQLite)
-- ═══════════════════════════════════════════════════════════════════
-- Conventions
-- -----------
--   * Calendar dates        TEXT  "YYYY-MM-DD"            (see src/core/datetime.js)
--   * Clock times           TEXT  "HH:mm" 24h             (legacy display "HH.mm" is derived)
--   * Audit stamps          TEXT  ISO-8601 UTC
--   * Booleans              INTEGER 0 / 1
--   * Money/calories/etc.   REAL or INTEGER as noted
--   * Every syncable table  has created_at + updated_at
--   * Deletes in Phase 1 are hard deletes. Phase 3 adds tombstones
--     (deleted_at) and a sync queue; the columns below are chosen so that
--     addition is a pure ALTER TABLE, never a rewrite.
--
-- The migration is idempotent: ids are deterministic, inserts use
-- INSERT OR REPLACE, and `schema_migrations` records what ran.
-- ═══════════════════════════════════════════════════════════════════

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version     INTEGER PRIMARY KEY,
  name        TEXT    NOT NULL,
  applied_at  TEXT    NOT NULL
);

-- ───────────────────────────────────────────────────────────────────
-- Settings: user-level configuration that used to be hard-coded.
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT ''
);

-- ───────────────────────────────────────────────────────────────────
-- Tasks: one row per routine task (was MASTER DATA, plus archived tasks
-- recovered from MASTER TRACKER's inactive zone).
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tasks (
  id              TEXT PRIMARY KEY,           -- slug of area, legacy-compatible
  area            TEXT NOT NULL,              -- task name as shown to the user
  head            TEXT NOT NULL DEFAULT '',   -- grouping bucket
  sub_category    TEXT NOT NULL DEFAULT '',
  planned_time    TEXT NOT NULL DEFAULT '',   -- legacy free text, e.g. "05:30 – 06:15"
  alternate_days  TEXT NOT NULL DEFAULT '',   -- "MON,WED" | "WeekA" | "MON|WeekA" | ""
  reference       TEXT NOT NULL DEFAULT '',   -- URL shown as a link button
  burn_calories   REAL NOT NULL DEFAULT 0,    -- MASTER DATA column F
  archived        INTEGER NOT NULL DEFAULT 0,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT '',
  updated_at      TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_tasks_area     ON tasks(area);
CREATE INDEX IF NOT EXISTS idx_tasks_archived ON tasks(archived, sort_order);

-- ───────────────────────────────────────────────────────────────────
-- One row per task per day. This is MASTER TRACKER un-transposed.
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tracker_entries (
  id           TEXT PRIMARY KEY,              -- tr_<task_id>_<date>
  task_id      TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  date         TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT '',      -- YES | NO | PARTIAL | '' (unknown)
  planned_time TEXT NOT NULL DEFAULT '',
  actual_time  TEXT NOT NULL DEFAULT '',
  reason       TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT '',
  updated_at   TEXT NOT NULL DEFAULT '',
  UNIQUE (task_id, date)
);

CREATE INDEX IF NOT EXISTS idx_tracker_date   ON tracker_entries(date);
CREATE INDEX IF NOT EXISTS idx_tracker_status ON tracker_entries(date, status);

-- A day can be explicitly abandoned with a reason. The legacy sheet kept
-- this in a separate "📊 ABANDONED REASON" row; statuses were also set NO.
CREATE TABLE IF NOT EXISTS day_abandons (
  date        TEXT PRIMARY KEY,
  reason      TEXT NOT NULL DEFAULT '',
  at          TEXT NOT NULL DEFAULT ''
);

-- ───────────────────────────────────────────────────────────────────
-- Work plan vs actual (was WORK PLAN VS ACTUAL).
-- `id` replaces the absolute sheet row number, which must never be
-- exposed again: deleting a row used to invalidate every client handle.
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS work_days (
  id                 TEXT PRIMARY KEY,        -- wd_<date>
  date               TEXT NOT NULL UNIQUE,
  day_name           TEXT NOT NULL DEFAULT '',
  planned_report     TEXT NOT NULL DEFAULT '',
  planned_occurrence TEXT NOT NULL DEFAULT '', -- free text: "2", "2x", "1 hr"
  actual_report      TEXT NOT NULL DEFAULT '',
  actual_occurrence  TEXT NOT NULL DEFAULT '',
  additional_report  TEXT NOT NULL DEFAULT '',
  notes              TEXT NOT NULL DEFAULT '',
  skipped            INTEGER NOT NULL DEFAULT 0,
  created_at         TEXT NOT NULL DEFAULT '',
  updated_at         TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_work_date ON work_days(date);

-- ───────────────────────────────────────────────────────────────────
-- Food catalogue + log (was FOOD_CALORIES_DB / FOOD_LOG).
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS foods (
  name          TEXT PRIMARY KEY,
  meal_types    TEXT NOT NULL DEFAULT '',     -- comma-separated meal names
  category      TEXT NOT NULL DEFAULT '',     -- Main | Gravy | Side
  sub_category  TEXT NOT NULL DEFAULT '',     -- Kolambu | Side1 | Side2
  calories      REAL NOT NULL DEFAULT 0,
  protein       REAL NOT NULL DEFAULT 0,
  default_qty   REAL NOT NULL DEFAULT 1,
  is_default    INTEGER NOT NULL DEFAULT 0,
  updated_at    TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS food_entries (
  id            TEXT PRIMARY KEY,             -- fe_<date>_<sort>
  date          TEXT NOT NULL,
  meal          TEXT NOT NULL DEFAULT '',
  slot          TEXT NOT NULL DEFAULT 'main', -- main | kolambu | side1 | side2
  main_food     TEXT NOT NULL DEFAULT '',
  main_qty      REAL NOT NULL DEFAULT 1,
  kolambu       TEXT NOT NULL DEFAULT '',
  kolambu_qty   REAL NOT NULL DEFAULT 1,
  side1         TEXT NOT NULL DEFAULT '',
  side1_qty     REAL NOT NULL DEFAULT 1,
  side2         TEXT NOT NULL DEFAULT '',
  side2_qty     REAL NOT NULL DEFAULT 1,
  time          TEXT NOT NULL DEFAULT '',     -- "HH:mm"
  calories      REAL NOT NULL DEFAULT 0,
  protein       REAL NOT NULL DEFAULT 0,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT '',
  updated_at    TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_food_date ON food_entries(date, sort_order);

-- ───────────────────────────────────────────────────────────────────
-- Nutrition per day (was NUTRITION_SUMMARY). Derived values are stored
-- because the legacy sheet is the user's historical record; new code
-- recomputes them through src/domain/nutrition.js.
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS nutrition_days (
  date            TEXT PRIMARY KEY,
  target          REAL NOT NULL DEFAULT 2300,
  food_consumed   REAL NOT NULL DEFAULT 0,
  food_deficit    REAL NOT NULL DEFAULT 0,
  workout_burn    REAL NOT NULL DEFAULT 0,
  watch_burn      REAL NOT NULL DEFAULT 0,
  total_deficit   REAL NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT '',
  updated_at      TEXT NOT NULL DEFAULT ''
);

-- ───────────────────────────────────────────────────────────────────
-- Health (was HEALTH_HABITS / HEALTH_LOG).
-- Targets are stored per day because the legacy sheet did; the product
-- defaults live in `settings`.
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS health_days (
  date            TEXT PRIMARY KEY,
  water           INTEGER NOT NULL DEFAULT 0,
  break_count     INTEGER NOT NULL DEFAULT 0,
  hair            INTEGER NOT NULL DEFAULT 0,
  face            INTEGER NOT NULL DEFAULT 0,
  teeth           INTEGER NOT NULL DEFAULT 0,
  water_target    INTEGER NOT NULL DEFAULT 27,
  break_target    INTEGER NOT NULL DEFAULT 9,
  hair_target     INTEGER NOT NULL DEFAULT 2,
  face_target     INTEGER NOT NULL DEFAULT 2,
  teeth_target    INTEGER NOT NULL DEFAULT 2,
  cycling_m       REAL NOT NULL DEFAULT 0,
  cycling_e       REAL NOT NULL DEFAULT 0,
  skipping        REAL NOT NULL DEFAULT 0,
  steps           INTEGER NOT NULL DEFAULT 0,
  saved_at        TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS health_events (
  id          TEXT PRIMARY KEY,               -- he_<at>_<row>
  at          TEXT NOT NULL DEFAULT '',       -- ISO timestamp
  date        TEXT NOT NULL,
  type        TEXT NOT NULL DEFAULT '',       -- WATER | BREAK | HAIR | FACE | TEETH
  value       REAL NOT NULL DEFAULT 1,
  source      TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_health_event_date ON health_events(date, type);

-- ───────────────────────────────────────────────────────────────────
-- Notes (was EVERYDAY_NOTES). The sheet stored newline-separated text
-- with status prefixes; v1 stores one row per item so items can be
-- toggled, reordered and synced individually.
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS note_items (
  id          TEXT PRIMARY KEY,               -- nt_<date>_<category>_<pos>
  date        TEXT NOT NULL,
  category    TEXT NOT NULL,                  -- positive | improve | common | learned | office
  position    INTEGER NOT NULL DEFAULT 0,
  text        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT '',       -- done | pending | ignored | '' (neutral)
  created_at  TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT '',
  UNIQUE (date, category, position)
);

CREATE INDEX IF NOT EXISTS idx_note_date ON note_items(date, category, position);

-- ───────────────────────────────────────────────────────────────────
-- Calendar items (was CALENDAR_ITEMS). event_id is the Google Calendar
-- link; it is preserved but meaningless outside the legacy backend.
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS calendar_items (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL DEFAULT 'reminder', -- birthday | anniversary | reminder
  date        TEXT NOT NULL DEFAULT '',         -- ISO date, may be '' for yearly wishes
  time        TEXT NOT NULL DEFAULT '',         -- "HH:mm"
  month       INTEGER,                          -- 1..12, recurrence
  day         INTEGER,                          -- 1..31, recurrence
  title       TEXT NOT NULL DEFAULT '',
  notes       TEXT NOT NULL DEFAULT '',
  remind_min  INTEGER NOT NULL DEFAULT 15,
  status      TEXT NOT NULL DEFAULT '',         -- '' | skipped
  last_year   INTEGER NOT NULL DEFAULT 0,       -- last year the wish was sent
  event_id    TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_calendar_date ON calendar_items(date);
CREATE INDEX IF NOT EXISTS idx_calendar_type ON calendar_items(type, status);

-- ───────────────────────────────────────────────────────────────────
-- Countdowns + aims. Aims used to join COUNTDOWNS by title; v1 stores a
-- real foreign key, so renaming a countdown no longer orphans the aim.
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS countdowns (
  id          TEXT PRIMARY KEY,
  emoji       TEXT NOT NULL DEFAULT '',
  title       TEXT NOT NULL DEFAULT '',
  deadline    TEXT NOT NULL DEFAULT '',       -- ISO date
  notes       TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_countdown_deadline ON countdowns(deadline);

CREATE TABLE IF NOT EXISTS aims (
  id            TEXT PRIMARY KEY,
  emoji         TEXT NOT NULL DEFAULT '',
  title         TEXT NOT NULL DEFAULT '',
  notes         TEXT NOT NULL DEFAULT '',
  start_date    TEXT NOT NULL DEFAULT '',     -- ISO date
  countdown_id  TEXT REFERENCES countdowns(id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL DEFAULT '',
  updated_at    TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS aim_entries (
  id          TEXT PRIMARY KEY,
  aim_id      TEXT NOT NULL REFERENCES aims(id) ON DELETE CASCADE,
  date        TEXT NOT NULL DEFAULT '',
  type        TEXT NOT NULL DEFAULT 'step',   -- step | note | ...
  text        TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_aim_entry_aim ON aim_entries(aim_id, date);

-- ───────────────────────────────────────────────────────────────────
-- Streak overrides (was STREAK_LOG). Derived streak lives in code.
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS streak_overrides (
  date        TEXT PRIMARY KEY,
  manual      TEXT NOT NULL DEFAULT '',       -- YES | NO | ''
  at          TEXT NOT NULL DEFAULT ''
);

-- ───────────────────────────────────────────────────────────────────
-- Time skips (was TIME_SKIPS): windows of the day deliberately skipped.
-- ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS time_skips (
  id          TEXT PRIMARY KEY,
  date        TEXT NOT NULL,
  from_time   TEXT NOT NULL DEFAULT '',       -- "HH:mm"
  to_time     TEXT NOT NULL DEFAULT '',
  title       TEXT NOT NULL DEFAULT '',
  notes       TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_time_skip_date ON time_skips(date);

-- ───────────────────────────────────────────────────────────────────
-- Views used by the UI. Keeping them in the schema means the app and the
-- migration agree on what "a day's completion" means.
-- ───────────────────────────────────────────────────────────────────
CREATE VIEW IF NOT EXISTS v_day_completion AS
SELECT
  date,
  SUM(CASE WHEN status = 'YES'     THEN 1 ELSE 0 END) AS yes,
  SUM(CASE WHEN status = 'NO'      THEN 1 ELSE 0 END) AS no,
  SUM(CASE WHEN status = 'PARTIAL' THEN 1 ELSE 0 END) AS partial,
  SUM(CASE WHEN status IN ('YES','NO','PARTIAL') THEN 1 ELSE 0 END) AS total
FROM tracker_entries
GROUP BY date;

CREATE VIEW IF NOT EXISTS v_day_completion_pct AS
SELECT
  date, yes, no, partial, total,
  CASE WHEN total > 0 THEN CAST(ROUND(yes * 100.0 / total) AS INTEGER) ELSE 0 END AS pct
FROM v_day_completion;

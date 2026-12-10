# Date & Time Formats — LifeOS v0 → v1

> The single biggest source of latent bugs in the current app.
> This document is the **contract for new code** and the migration map
> for old code. Implementation: `src/core/datetime.js` (tested in
> `tests/datetime.test.mjs`).

---

## 1. The rule for all new code

| Purpose | Type | Example |
|---|---|---|
| Calendar date (in memory) | `{ y, m0, d }` — `m0` is **0-based** | `{ y: 2026, m0: 11, d: 10 }` |
| Storage / API / sort key | ISO date string | `2026-12-10` |
| Display to the user | `dd-MMM-yyyy` | `10-Dec-2026` |
| Clock time (storage) | `HH:mm` 24-hour | `18:05` |
| Clock time (legacy display) | `h.mm AM/PM` | `6.05 PM` |
| Instant / audit stamp | ISO-8601 UTC | `2026-12-10T12:35:00.000Z` |
| IANA timezone | string, never an offset | `Asia/Kolkata` |

**Never** construct a date with `new Date('10-Dec-2026')`. That string is
not part of the ECMAScript grammar; V8 happens to parse it, but the
result depends on the host's local zone and the engine version. Use
`parseDMY()` instead.

**Never** subtract Date objects to get "days between" without going
through UTC midnight. DST makes `(b - a) / 86400000` return 0.9583.

---

## 2. Accepted input formats (legacy compatibility)

`parseDMY()` accepts all of these and returns a civil date or `null`:

| Input | Origin | Notes |
|---|---|---|
| `10-Dec-2026` | canonical UI / API | |
| `1-Dec-2026` | Sheets rows typed by hand | 1-digit day is allowed |
| `1-Oct-26` | `WORK PLAN VS ACTUAL` column A | 2-digit year → 2000+ |
| `2026-12-10` | ISO date | |
| `2026-12-10T12:35:00.000Z` | `new Date().toISOString()` | date part only, no zone shift |
| `Date` object | Sheets `getValues()` | uses **local** getters, matching `Utilities.formatDate` |
| `{ y, m0, d }` | new code | validated |

Rejected (returns `null`, never guessed):

- `10/12/2026` — ambiguous day/month order.
- `31-Feb-2026` — impossible date.
- `2026-13-01` — impossible month.
- en-US long dates (`Thu Dec 10 2026 …`) — only `parseDMY`-style and ISO
  are supported in the new module. The legacy `Code.js parseDMY()`
  additionally accepts this shape; if any stored value relies on it,
  normalize it during export, not at runtime.

---

## 3. Legacy behaviours that must be preserved exactly

These are **data semantics**, not bugs to fix silently.

### 3.1 Week A/B parity

`Code.js getWeekNumberForDate()` and `index.html Util.weekNum()` use:

```js
const first = new Date(year, 0, 1);
const past  = (date - first) / 86400000;
return Math.ceil((past + first.getDay() + 1) / 7);
```

This is **not** ISO-8601. It is a Sunday-anchored running count.
It drives `WeekA` / `WeekB` in `MASTER DATA.Alternate Days`, so changing
it silently changes which tasks appear on which days.

`src/core/datetime.js` exposes it as `legacyWeekNumber()` (verified
against the original in tests) and offers `isoWeekNumber()` for new
features only. Do not swap one for the other.

### 3.2 Two-digit years

`1-Oct-26` is always **2026**, never 1926. Legacy `parseDMY` does
`parseInt(parts[2])`, which yields `26`; callers then treat it as a year
near 2000. The new module normalizes to `2000 + yy`.

### 3.3 Dot times

`HH.mm` is the display convention (`05.30`, `09.15`). Sheets also
returns times as day fractions (`0.375` = 09:00). Both are handled by
`parseDotTime()`.

Important: `hhmmToMin()` in `Code.js` does
`String(val).trim().replace(':', '.')` — so `"5.3"` means **05:03**, not
05:30. `parseDotTime('9.5')` matches that (`{ h: 9, m: 5 }`).

### 3.4 Date-only strings are parsed as local, ISO timestamps as UTC

- `parseDMY('2026-12-10')` → the civil date `2026-12-10` (no shift).
- `parseDMY('2026-12-10T23:30:00.000Z')` → the **date part** `2026-12-10`,
  i.e. the UTC date, matching legacy `getUTCFullYear()` usage.
- A real `Date` uses local getters, matching `Utilities.formatDate`.

Mixing these two rules is intentional legacy behaviour; document it in
the migration mapping rather than "fixing" it per call site.

### 3.5 Tracked date columns are newest-first

`MASTER TRACKER` inserts each new date at column F, pushing older dates
right. Any reader that assumes ascending order is wrong.

---

## 4. Known defects in the current code

| # | Where | Problem |
|---|---|---|
| 1 | `Code.js` 48+ sites | `Utilities.formatDate(new Date(x), …)` on `dd-MMM-yyyy` strings relies on the V8 legacy parser. |
| 2 | `Code.js getTasksForDate` | `new Date(dateString)` then `.getDay()` — legacy parse + host zone. |
| 3 | `index.html` 48 sites | `new Date(state.date)` where `state.date` is `YYYY-MM-DD` → parsed as **UTC midnight**, so any zone west of UTC shows the previous day. |
| 4 | `index.html DashboardTab` | `new Date(state.date || Util.todayISO())` then `toLocaleDateString` — same UTC-midnight shift. |
| 5 | `Code.js dateToISO` | `new Date('10-Dec-2026')` → may be `Invalid Date` in strict engines; the function has no guard. |
| 6 | `Code.js hhmmToMin` | No range check: `"99.99"` → 6039 minutes. |
| 7 | `Code.js parseDMY` | Accepts en-US long dates via `new Date(s)`; non-deterministic across engines. |
| 8 | Everywhere | Timezone hard-coded to `Asia/Kolkata`; the product needs per-user zones. |
| 9 | `AIMS` ↔ `COUNTDOWNS` | Joined by **title**, so a rename breaks the deadline link. |
| 10 | `EVERYDAY_NOTES` | Item IDs regenerated on read (`'n' + Date.now()`), so they can't be diffed or synced. |

### Why #3/#4 matter even though the author is in IST

`Asia/Kolkata` is UTC+05:30, so `new Date('2026-12-10')` → 10 Dec 05:30
local → renders as 10 Dec. The bug is invisible locally and appears for
any user west of UTC. Since the product will ship outside India, this
must be fixed before release.

---

## 5. Migration mapping for Phase 1

| Old value | New column | Transform |
|---|---|---|
| `MASTER TRACKER` column header `10-Dec-2026` | `tracker_entries.date` TEXT `2026-12-10` | `dmyToISO()` |
| `WORK PLAN VS ACTUAL.Date` `1-Oct-26` | `work_days.date` | `dmyToISO()` (2-digit year → 2000+) |
| `CALENDAR_ITEMS.Date` `'01-Oct-2026` | `calendar_items.date` | strip `'`, `dmyToISO()` |
| `TIME_SKIPS.Date` `'01-Oct-2026` | `time_skips.date` | strip `'`, `dmyToISO()` |
| `HEALTH_LOG.Timestamp` ISO | `health_events.at` | keep ISO-8601 |
| `NUTRITION_SUMMARY.Date` | `nutrition_days.date` | `dmyToISO()` |
| `STREAK_LOG.Date` | `streak_overrides.date` | `dmyToISO()` |
| `AIM_ENTRIES.Date` | `aim_entries.date` | `dmyToISO()` |
| `COUNTDOWNS.Deadline` | `countdowns.deadline` | `normalizeDMY()` then `dmyToISO()` |
| `FOOD_LOG.Date` | `food_entries.date` | `dmyToISO()` |

Validation rule for the importer: **any row that fails to parse is
written to `migration/rejects.csv` with the original string** — never
dropped, never guessed.

Post-import checks:

1. `COUNT(*)` per sheet equals exported row count.
2. `MIN(date)` / `MAX(date)` equal the original extremes.
3. Weekly completion % for 4 sample weeks matches the old dashboard.
4. Streak current/longest for 4 sample dates matches `streakLoad()`.
5. Countdown ↔ Aim links resolve to exactly one row each.

---

## 6. API surface of `src/core/datetime.js`

```js
// civil dates
civil(y, m0, d)          isValidCivil(c)
toISO(c)                 toDMY(c)
parseISO(v)              parseDMY(v)
isoToDMY(v)              dmyToISO(v)          normalizeDMY(v)
todayCivil(tz, now)      todayISO(tz, now)    todayDMY(tz, now)
addDays(c, n)            diffDays(a, b)       dayOfWeek(c)
compareCivil(a, b)       isSameCivil(a, b)
legacyWeekNumber(c)      isLegacyWeekA(c)     isoWeekNumber(c)

// clock times
parseClock(v)            parseTimeRange(v)    parseDotTime(v)
formatDotTime(t)         formatTime12(t)
minutesToHHMM(n)         hhmmToMinutes(v)

// shape predicates
isDMY(v)                 isISO(v)
```

All functions are pure, timezone-explicit, and return `null`/`''` on
invalid input instead of throwing — except `civil()`, `toISO()`,
`toDMY()`, `addDays()` and `diffDays()`, which throw `RangeError` because
they are programmer-facing and a bad value there is a bug, not user data.

# API Contract — LifeOS v0 (Apps Script)

> Frozen description of the current backend so Phase 1 can replace it
> without guessing. Source of truth: `Code.js` → `doGet` / `doPost`.
> Contract guard: `node tools/check-contract.mjs`.

---

## 1. Transport

### GET

```
GET <API_URL>?action=test
GET <API_URL>?action=load&date=dd-MMM-yyyy
GET <API_URL>?action=food-db
```

All GET responses are JSON. `action` defaults to `test`.

### POST

```http
POST <API_URL>
Content-Type: text/plain;charset=utf-8   (Apps Script convention)
```

Body:

```json
{
  "action": "save-tracker",
  "date": "10-Dec-2026",
  "data": { "submissions": [] }
}
```

- `action` — required.
- `date` — optional; defaults to today in the **script timezone**
  (`Asia/Kolkata`). Frontend sends `dd-MMM-yyyy`.
- `data` — action-specific object; defaults to `{}`.

Every response is HTTP 200 with a JSON body (Apps Script `ContentService`
does not set real HTTP status codes). Errors look like:

```json
{ "status": "error", "message": "…" }
```

Success responses always include `status: "success"` (some handlers add
it after computing the payload).

### CORS

`doOptions` returns an empty text response. Apps Script endpoints are
callable cross-origin; there is no authentication layer.

---

## 2. Caching behaviour

`doPost` clears these before running any action:

| Cache key | TTL | Used by |
|---|---|---|
| `lifeos_load_<dd-MMM-yyyy>` | 60 s | `load` |
| `dash_v2_today_<date>` | 300 s | `dashboard` |
| `dash_v2_week_<date>` | 300 s | `dashboard` |
| `dash_v2_month_<date>` | 300 s | `dashboard` |

After every POST it also calls `remSyncAllToCalendar()` (best-effort), so
writes can have Google Calendar side effects.

---

## 3. Action catalog

| Action | Request `data` | Response (top-level) |
|---|---|---|
| `load` | `{}` | `status, date, tasks[], submissions[], foodLog[], foodDefaults{}, foodDb{}, workoutBurn, healthHabits{}, healthLog[], notes{}, notesHistory[], calendarItems[], abandoned, abandonReason` |
| `autosave` | `{ tab, …payload }` where tab ∈ `routine\|health\|food\|notes\|rem` | `{ status, tab, at }` |
| `save-tracker` | `{ submissions: [{ area, status, plannedTime, actualTime, reason }] }` | `{ status }` |
| `save-food` | `{ entries: [{ meal, slot, mainFood, mainQty, kolambu, kolambuQty, side1, side1Qty, side2, side2Qty, time, calories, protein }] }` | `{ status, count, totalCalories }` |
| `save-health-habits` | `{ water, break, hair, face, teeth, watch, healthLog? }` | `{ status, water, break, hair, face, teeth, cyclingM, cyclingE, skipping, steps }` |
| `save-notes` | `{ notes: { positive[], improve[], common[], learned[], office[] } }` | `{ status, saved }` |
| `save-calendar-items` | `{ items: [calendarItem] }` | `{ status, count }` |
| `dashboard` | `{ period: "today"\|"week"\|"month" }` | see §4.2 |
| `countdown-load` | `{}` | `{ status, items[] }` |
| `countdown-save` | `{ id?, title, deadline, notes }` | `{ status, id? }` |
| `countdown-reminders` | `{}` | result of `countdownSyncAllReminders()` |
| `countdown-delete` | `{ id }` | `{ status }` |
| `countdown-status` | `{ id, status }` | `{ status }` |
| `reminder-sync-all` | `{}` | sync summary |
| `five-slot-backfill` | `{}` | alias of `reminder-sync-all` |
| `aim-load` | `{}` | `{ status, aims[], entries{} }` |
| `aim-save` | `{ id?, emoji, title, notes, startDate, deadline? }` | `{ status, id? }` |
| `aim-delete` | `{ id }` | `{ status }` |
| `aim-entry-add` | `{ aimId, date, type, text }` | `{ status, id }` |
| `aim-entry-update` | `{ id, text, … }` | `{ status }` |
| `aim-entry-delete` | `{ id }` | `{ status }` |
| `streak-load` | `{}` | see §4.4 |
| `streak-toggle` | `{ date, force? }` | `{ status, date, value }` |
| `streak-heatmap` | `{}` | `{ status, days[] }` |
| `abandon-day` | `{ reason }` (date is top-level) | `{ status, tasksMarked, reason }` |
| `unabandon-day` | `{}` | `{ status, … }` |
| `time-skips-load` | `{}` | `{ status, items[] }` |
| `time-skips-save` | `{ id?, date, from, to, title, notes }` | `{ status, id }` |
| `time-skips-delete` | `{ id }` | `{ status }` |
| `work-plan-load` | `{ year, month }` (month 0-based) | see §4.3 |
| `work-actual-save` | `{ rowIdx, actual, actualOcc }` | `{ status, rowIdx }` |
| `work-additional-add` | `{ rowIdx, text }` | `{ status, rowIdx, additional }` |
| `work-additional-update` | `{ rowIdx, text }` | `{ status }` |
| `work-additional-delete` | `{ rowIdx }` | `{ status }` |
| `work-notes-save` | `{ rowIdx, text }` | `{ status }` |
| `ensure-today-column` | `{}` | **not implemented in `doPost`** (known gap) |

---

## 4. Important response shapes

### 4.1 `load`

```json
{
  "status": "success",
  "date": "10-Dec-2026",
  "tasks": [
    { "id": "wake-up", "head": "Morning", "subCategory": "", "area": "Wake up",
      "plannedTime": "05:30 – 06:00", "reference": "" }
  ],
  "submissions": [
    { "area": "Wake up", "status": "YES", "plannedTime": "…",
      "actualTime": "…", "reason": "" }
  ],
  "foodLog": [ { "meal": "Breakfast", "mainFood": "Idli", "calories": 300, "…": "…" } ],
  "foodDefaults": { "Breakfast": { "main": { "name": "Idli", "qty": 2 } } },
  "foodDb": { "Idli": { "mealType": "Breakfast", "category": "Main", "calories": 150, "protein": 4, "defaultQty": 2, "isDefault": true } },
  "workoutBurn": 220,
  "healthHabits": { "hasRow": true, "water": { "count": 3, "target": 12 }, "…": "…",
                    "watch": { "cyclingM": 0, "cyclingE": 0, "skipping": 0, "steps": 0 } },
  "healthLog": [ { "timestamp": "…", "date": "10-Dec-2026", "type": "WATER", "value": 1, "source": "app" } ],
  "notes": { "positive": [], "improve": [], "common": [], "learned": [], "office": [] },
  "notesHistory": [ { "date": "09-Dec-2026", "positive": [], "…": "…" } ],
  "calendarItems": [ { "id": "…", "type": "birthday", "date": "01-Oct-2026", "time": "09.00",
                       "month": 10, "day": 1, "title": "…", "remindMin": 1440,
                       "status": "", "lastYear": 0, "eventId": "" } ],
  "abandoned": false,
  "abandonReason": ""
}
```

Notes:

- Note item IDs are **not** stable across loads.
- `healthHabits` targets come from the sheet (defaults 12/15/2/2/2), while the
  UI advertises 27/9/2/2/2 — see DATA-INVENTORY §6.
- `calendarItems` is the entire list, not filtered by date.

### 4.2 `dashboard`

```json
{
  "status": "success",
  "period": "week",
  "start": "07-Dec-2026",
  "end": "13-Dec-2026",
  "daily": [
    { "date": "07-Dec-2026", "yes": 8, "no": 2, "partial": 1,
      "total": 11, "pct": 73, "hasData": true,
      "heads": { "Morning": { "yes": 3, "no": 0, "partial": 0 } } }
  ],
  "totals": { "daysWithData": 5, "totalTasks": 55, "totalYes": 40,
              "totalNo": 10, "totalPartial": 5, "avgCompletion": 73 },
  "byHead": { "Morning": { "yes": 20, "no": 2, "partial": 1, "total": 23, "pct": 87 } },
  "health": { "water": 5.2, "break": 3.1, "hair": 0.8, "face": 0.9, "teeth": 1.2,
              "hitDays": { "water": 1, "break": 0, "hair": 0, "face": 0, "teeth": 0 } },
  "nutrition": { "foodAvg": 2100, "burnAvg": 240, "deficitAvg": 440 },
  "streaks": { "completion": 3, "best": 4 },
  "best": { "date": "…", "pct": 91, "…": 0 },
  "worst": { "date": "…", "pct": 40, "…": 0 }
}
```

### 4.3 `work-plan-load`

```json
{
  "status": "success",
  "year": 2026,
  "month": 9,
  "rows": [
    { "rowIdx": 42, "date": "1-Oct-26", "day": 1, "dow": "Thu",
      "planned": "INPUT", "plannedOccRaw": 2,
      "actual": "INPUT", "actualOccRaw": 2,
      "additional": "", "notes": "", "skip": false }
  ],
  "dropdown": ["INPUT", "TIME", "…"]
}
```

`rowIdx` is the **absolute sheet row** — treat it as a transient handle.

### 4.4 `streak-load`

```json
{
  "status": "success",
  "days": [ { "date": "2026-11-11", "on": true } ],
  "current": 3,
  "longest": 9,
  "total": 18,
  "today": true
}
```

---

## 5. Semantics and risks

### Write model

- **Whole-field writes**: `save-calendar-items` deletes and rewrites every row;
  `save-notes` replaces the whole day row; `save-food` deletes the date and
  rewrites entries; `save-tracker` clears the date column.
- **No optimistic concurrency**: last writer wins; no `updated_at` checks.
- **No idempotency keys**: retries can duplicate side effects (calendar events,
  health log rows).
- **Side effects**: every POST runs `remSyncAllToCalendar()`; tracker saves also
  run reconciliation and nutrition updates.

### Validation

Minimal: required IDs/dates are checked in some handlers, but there is no
schema validation, length limit, or sanitization of text fields.

### Security

- Web app is deployed as `USER_DEPLOYING` + `ANYONE_ANONYMOUS`.
- The URL is embedded in the public `index.html`.
- No auth, no per-user isolation, no rate limiting.
- This is acceptable only for the current single-user personal app.

### Failure modes

- Apps Script execution limit (6 min) can truncate large syncs.
- Quotas on Calendar / Sheets can make writes silently fail (many `try/catch(_)`).
- HTTP status is always 200; callers must inspect `status`.

---

## 6. Contract guard

`node tools/check-contract.mjs` verifies:

1. Every `API.post('<action>')` in `index.html` is routed by `doPost`.
2. Every backend action is either used or documented as backend-only.
3. The duplicated `WORK_REPORT_OPTIONS` lists contain the same items.
4. `.claspignore` restricts `clasp push` to `Code.js`, `index.html`,
   `appsscript.json`.
5. The anonymous web-app deployment is reported as a warning until Phase 3.

Known gaps are intentionally allow-listed in `tools/check-contract.mjs`:

| Gap | Meaning |
|---|---|
| `ensure-today-column` | UI button calls it; no backend case exists. |
| `five-slot-backfill` | Legacy alias, unused by the UI. |
| `work-additional-add` | Backend API kept; UI replaces text instead. |

When a gap is fixed, the checker warns so this table and the allow-list are
updated in the same commit.

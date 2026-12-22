# Performance Baseline — LifeOS v0 (Phase 0)

> Numbers captured before any product rewrite, so Phase 1+ can prove
> improvement instead of asserting it.
>
> Reproduce the static half with:
>
> ```bash
> node tools/perf-baseline.mjs          # human-readable
> node tools/perf-baseline.mjs --json   # machine-readable
> ```
>
> The script only measures files on disk. It cannot measure Apps Script
> latency — that needs a deployment and a device. §5 is the protocol for
> recording those by hand.

---

## 1. Measured: 2026-12-10

Machine: Windows 11, Node v24.21.0, x64. Gzip level 9.

### Transfer size

| File | Raw | Gzip |
|---|---:|---:|
| `index.html` | 348.5 KB | **67.3 KB** |
| `Code.js` (server-side, not shipped to the client) | 164.9 KB | 33.5 KB |
| `appsscript.json` | 0.2 KB | 0.2 KB |
| **Client download** | **348.5 KB** | **67.3 KB** |

`index.html` is the entire client: HTML + CSS + JS in one file, one
`<style>`, one inline `<script>`, zero external scripts, zero fonts,
zero images. Good for cold-start request count, bad for cacheability:
any one-character edit invalidates the whole 67 KB.

### Parse cost (compile once, no execution)

| File | Compile time |
|---|---:|
| `index.html` inline JS | 5.5 ms |
| `Code.js` | 2.1 ms |

Compile time is not the bottleneck on desktop; on a low-end Android
WebView expect roughly 5–10× that (~30–60 ms), still small compared to
network + Apps Script.

### Code shape (hotspot counters)

| Metric | Count |
|---|---:|
| `new Date(...)` in `index.html` | 48 |
| `new Date(...)` in `Code.js` | 107 |
| `.innerHTML =` assignments (frontend) | 89 |
| `API.post(...)` call sites (frontend) | 40 |
| `setTimeout(...)` (frontend) | 17 |
| `setInterval(...)` (frontend) | 1 |
| `localStorage.*` references | 18 |
| `sessionStorage.*` references | 2 |
| `fetch(...)` calls | 7 |
| `serviceWorker` references | **0** |
| `<link rel="manifest">` references | **0** |
| `.setValue(...)` (backend, per-cell writes) | 69 |
| `.getRange(...)` (backend) | 144 |
| `getDataRange()` (backend) | 62 |
| `Utilities.formatDate(...)` (backend) | 62 |
| `SpreadsheetApp.*` calls (backend) | 45 |
| `CalendarApp.*` calls (backend) | 21 |

### New core: `src/core/datetime.js`

| Metric | Value |
|---|---:|
| Throughput (parse + format + add, mixed) | ~2.4–3.0 M ops/sec |
| 336,000 ops | 114–140 ms |

That is ~0.4 µs per operation. Date handling is not a performance
concern once centralised; it is a **correctness** concern.

---

## 2. Where the time actually goes

The user-visible cost is three layers, in this order:

```
WebView boot  →  index.html download/parse  →  Apps Script round-trip  →  render
     ~0.3–1 s        67 KB gzip, ~10–60 ms        0.8–6 s (dominant)      ~20–100 ms
```

### 2.1 Apps Script round-trip dominates

Each `API.post` is a fresh HTTPS request to `script.google.com`, which:

1. authenticates the anonymous request,
2. **cold-starts a JS runtime** (typically 300–1500 ms when idle),
3. opens the bound spreadsheet,
4. runs the action,
5. serialises JSON.

`load` is the worst action: `loadPayload()` reads *eight* independent
data sources in one call (tracker, tasks, food log, food DB, health
habits, health log, notes + 7-day history, calendar items), and
`getTasksForDate()` and `loadTrackerForDate()` both call into
`MASTER DATA` / `MASTER TRACKER` separately (`Code.js:165`, `:487`).

There is a 60 s cache (`lifeos_load_<date>`) but `doPost` **deletes that
key on every POST** (`Code.js:68`), including on `load` itself — so the
cache only helps repeated GET-style reads that never happen in practice.

### 2.2 The dashboard is not incremental

`getDashboardData('week')` builds 7 date strings, then calls
`readTrackerGrid(days)`, `readHealthGrid(days)`, `readNutritionGrid(days)`
— i.e. reads three full sheets and filters in JS. For `month` that is up
to 31 days × every tracker row. The 5-minute `dash_v2_*` cache is also
cleared by every POST (`Code.js:69–74`), so switching tabs after any save
recomputes everything.

### 2.3 Calendar sync runs on every write

`saveCalendarItems()` ends with `remSyncAllToCalendar()`
(`Code.js:1810`). That walks the 4 LifeOS calendars and creates/updates
events. A simple "save notes" POST therefore pays for calendar work it
does not need. With ~21 `CalendarApp` call sites, this is the most likely
source of the 6-minute execution-limit failures on large syncs.

### 2.4 Every save rewrites whole entities

| Action | Write pattern |
|---|---|
| `save-calendar-items` | clear all rows, rewrite all rows (`Code.js:1785–1808`) |
| `save-food` | delete all rows for the date, append the new set |
| `save-notes` | replace the whole day row |
| `save-tracker` | `clearContent().clearFormat()` the entire date column, then rewrite |

Correctness aside, this makes each save proportional to total data size,
not to the size of the change. It is also why concurrent edits lose data.

### 2.5 Frontend re-renders whole tabs

`Tabs.switch()` hides/shows prebuilt containers and calls a `render()`
per tab (`index.html:9191–9218`). Tabs rebuild large blocks with
`.innerHTML` (89 assignments). `state.workData = null` on every Notes
entry forces a refetch (`index.html:9203–9208`). There is no
virtualisation and no diffing; at current data sizes it is fine, but it
sets a ceiling that a product with years of data will hit.

### 2.6 Boot does redundant work

`App.boot()` (`index.html:9460`) wires ~10 handlers, calls
`NotesTab.loadHist()`, `Tabs.init()`, then `Tabs.switch('notes')` — which
renders Notes *before* the cache is applied (`:9528`). So the first paint
is empty, then repainted from cache, then repainted again from the
network response. Three paints where one would do.

There is no service worker and no manifest, so:

- the WebView cannot serve the shell from cache offline,
- every launch is a network launch,
- the APK wrapper is the only "install" story.

---

## 3. Prioritised fixes (for Phase 1+)

Ordered by user-visible impact per unit of risk. None are done in Phase 0.

| # | Fix | Expected effect | Risk |
|---|---|---|---|
| 1 | Split the single `load` call into `load-shell` (tasks + calendar + food DB, cacheable for hours) and `load-day` (one date) | removes 5+ sheet reads from the critical path; biggest win on cold start | Medium — touches both halves |
| 2 | Stop invalidating `lifeos_load_*` on unrelated actions; invalidate only the affected date/key | cache actually works on re-entry and tab switches | Low |
| 3 | Move calendar sync to a **time-driven trigger** (or a debounced job) instead of every POST | saves ~0.5–3 s on every write; removes quota failures | Low |
| 4 | Batch backend reads: one `getValues()` per sheet, index by date in memory | 31-day dashboard from N reads to 3 | Medium |
| 5 | Add a service worker + manifest; cache the shell and last payload | near-instant repeat launch, real offline mode | Low (additive) |
| 6 | Cache-first boot: apply `localStorage` payload **before** first render | removes one empty paint and the layout shift | Low |
| 7 | Replace per-cell `.setValue()` loops with a single `setValues()` matrix write | 69 setValue sites → a handful of range writes | Medium |
| 8 | Stop rebuilding whole tabs; update the changed subtree | smooth scrolling with multi-year data | High — needs a framework decision |
| 9 | Replace `getDataRange()` full-sheet reads with targeted ranges | less JSON, less CPU, less quota | Medium |
| 10 | Add `gzip`/`br` + long-cache headers at the CDN for the product build | 67 KB → served once | Low (deployment) |

---

## 4. Budgets for the product (proposed)

These are targets for Phase 1, not current measurements.

| Metric | Target | Rationale |
|---|---:|---|
| Cold start to interactive (3G, mid Android) | **< 1.5 s** | local-first SQLite makes this achievable |
| Warm start to interactive | **< 400 ms** | shell cached, data local |
| Shell download (gzip) | **< 150 KB** | one screen's worth of CSS/JS |
| Tab switch render | **< 50 ms** | no network on switch |
| Save round-trip (local) | **< 20 ms** | write to SQLite, sync later |
| Sync reconciliation | **< 2 s** | background, never blocks UI |
| Battery: background sync | **≤ 1 wake/15 min** | platform-friendly |

The single decision that makes these reachable: **the UI must never wait
on Apps Script**. Writes go to local storage first; the network is a
background reconciler.

---

## 5. Manual device measurement protocol

Record these in the table below after any release build. Use the
Android WebView remote inspector (`chrome://inspect`) or Chrome
DevTools → Performance for the PWA.

1. **Cold start**: force-stop the app, clear WebView cache, launch,
   record time to first contentful paint and to "tabs are clickable".
2. **Warm start**: close (not force-stop), relaunch, same two marks.
3. **Load round-trip**: DevTools Network, filter `script.google.com`,
   record `load` and `dashboard` durations on Wi-Fi and on 4G.
4. **Save round-trip**: tap a status, record time until the toast/check
   appears and until the next `load` reflects it.
5. **Tab switch**: switch Notes → Routine → Dashboard three times,
   record long tasks > 50 ms.
6. **Memory**: DevTools Memory, take a heap snapshot after 10 minutes
   of use; note JS heap size.

### Results log

| Date | Build | Device | Cold start | Warm start | `load` (Wi-Fi / 4G) | Save | Notes |
|---|---|---|---:|---:|---|---:|---|
| — | v0-personal | — | — | — | — / — | — | baseline not yet captured on device |

> Fill this in on the next device session. Until then, only the static
> numbers in §1 are authoritative.

---

## 6. How to keep this document honest

- Re-run `node tools/perf-baseline.mjs` before and after each
  performance-related change; paste both outputs in the PR/commit body.
- Keep the hotspot counters monotonic: `new Date` count should fall,
  `serviceWorker` count should go from 0 to 1, per-cell `setValue`
  should fall.
- Do not add a target to §4 without a measurement that justifies it.

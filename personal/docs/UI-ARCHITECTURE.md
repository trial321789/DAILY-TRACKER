# UI Architecture (Phase 2)

> The new frontend is framework-free on purpose: the risky migration is
> the data, not the rendering, so the UI stays small and replaceable.
> Default stack from `docs/PRODUCT-ROADMAP.md`: vanilla Web Components +
> a tiny store. This first slice uses plain render functions instead of
> custom elements; components can wrap them later without changing the
> view models.

---

## 1. Layers

```
src/ui/
  index.html        preview shell
  tokens.css        design tokens (extracted from the live index.html)
  app.js            browser bootstrap: store + router + events
  store.js          observable store (pure)
  router.js         hash routes  #tab/YYYY-MM-DD (pure)
  format.js         display helpers (pure)
  view-model.js     read data -> formatted view state (pure)
  render.js         view state -> HTML strings (pure)
  legacy-repository.js  adapter over the live Apps Script backend
src/data/
  memory-repository.js  synchronous table cache (demo + native runtime)
  capacitor-sqlite.js   hydrate/write-through bridge (native)
```

`src/data/legacy-api.js` is the transport for the live backend
(`POST { action, date, data }` as text/plain, JSON in, JSON out).

Data flows one way:

```
repository (SQLite | legacy | demo) ──► view-model ──► render ──► innerHTML
        ▲                                                          │
        └────────────── delegated events (data-action) ───────────┘
```

- **View models never touch the DOM.** They are tested in Node against
  the migrated fixture.
- **Renderers never read the database.** They only interpolate a view
  model, and every value is escaped.
- **The repository interface is the seam.** Production uses
  `createRepository()` from `src/data/repository.js`; the live preview
  uses `createLegacyRepository()`; the offline preview and the native
  runtime use `createMemoryRepository()` (on native, hydrated from
  Capacitor SQLite with write-through). Same reads, so the same views
  drive all of them.

## 2. Why not a framework now

- Zero dependencies keeps the migration tool and the tests runnable
  with no install step.
- The UI is being rebuilt against a data layer that is still settling;
  a framework would add a second migration on top of the first.
- Web Components (custom elements + shadow-free templates) are the
  planned wrapper once screens stabilise. If the app grows past ~15
  screens, the roadmap's fallback is Svelte.

## 3. Routing and state

- Routes are `#dashboard`, `#routine/2026-12-10`, … (`#tab/date`).
  `parseRoute` validates the tab against `TABS` and the date with
  `isISO`; anything invalid falls back to the dashboard rather than
  throwing. The dashboard is the default tab; the date defaults to today.
- The store is a single object (`route`, `repo`, `ready`, `revision`).
  `set()` merges a patch, ignores empty patches, and notifies once.
- After an in-memory write, `app.js` bumps `revision` so the view
  re-renders. The SQLite repository will be synchronous in the same way;
  async drivers can return promises without changing the views.

## 4. Preview vs product

Three adapters implement the same read interface:

| | Demo (`memory-repository.js`) | Legacy (`legacy-repository.js`) | Native (`memory-repository.js` + `capacitor-sqlite.js`) | Product (`repository.js`) |
|---|---|---|---|---|
| Data | fixture JSON | live Apps Script backend | SQLite on device | SQLite (Node) |
| Persistence | none | Google Spreadsheet | SQLite | database file |
| Needs network | no | yes | no | no |
| Writes | in-memory only | real legacy actions | in-memory + write-through | SQL |
| Purpose | visual check | transition / real data now | Android app | migration, tests |

The preview defaults to the demo adapter. Passing
`?api=<web-app-url>` (stored in `localStorage.lifeos.apiUrl`) switches to
the legacy adapter: `refresh(date)` loads one day and caches it,
`refreshAux()` loads countdowns, aims and time skips, and every write goes
straight to the existing backend. Date changes reload before rendering,
so stale rows are never shown.

The demo adapter is explicitly not shipped and not tested for
persistence; `demo-repository.js` says so at the top. It exists so the
UI can be checked without a browser SQLite driver.

## 5. Running it

```powershell
node tools/serve.mjs          # or: npm run serve
# demo
#   http://localhost:8787/src/ui/
# live backend
#   http://localhost:8787/src/ui/?api=https%3A%2F%2Fscript.google.com%2F...%2Fexec
```

The server is zero-dependency and serves the repo root (so the UI can
load modules and the fixture). It only allows GET/HEAD and refuses
paths outside the root.

The web build is also an installable PWA: `manifest.webmanifest` and
`sw.js` (registered only in the browser, never in the native app) cache
the shell so it opens offline. `tools/build-web.mjs` injects the app
version into the worker's cache name on every build.

The live adapter was checked against the real deployment: the `load`
payload matches `docs/API-CONTRACT.md` §4.1 (47 tasks, 6 heads, health
counts/targets, calendar items), task listing works with zero
submissions, and date changes reload through the hash router.

## 6. What this slice covers

| Screen | Status |
|---|---|
| App shell, collapsible drawer navigation, hash routing, date picker | done |
| Dashboard (default) | done (cumulative all-time stats, 14-day chart, today card) |
| To Do (routine) | done (linear time sections, category labels, no-flicker status cycling, plan/actual with cascade shift, sticky progress header, abandon/undo) |
| Health | done (one container per habit, AM/PM timestamps, 9 am – 6 pm) |
| Workout | done (activity in minutes; Physical/Mind containers split at noon) |
| Food | done (meals, per-meal totals, stored/computed nutrition, add/delete) |
| Notes | done (one coloured card per category, looping carousel with arrows in the header, prefix statuses, add under header) |
| Reminders | done (add first, then upcoming/past, relative days, edit/delete) |
| Countdown | done (add first, then days left, past deadlines, edit/done/delete) |
| Aims | done (countdown link, entries, add/edit/delete aim, add/delete entry) |
| Work | done (Today, Week, Month with drill-down, Edit, Plan with double confirmation) |
| Master | done (time-section slides, labeled time/date pickers, weekday + week parity, alternate linking, copy/delete, event editor) |

Writes wired so far: routine status cycling, abandon/undo, health
counters, notes toggle/edit/delete/add, food add/delete, countdown
add/edit/done/delete, reminders add/edit/delete, aims add/edit/delete and
entries, work plan save, task save. Every write goes through the same
repository method on all three adapters. The next Phase 2 gaps are the
driver, time skips and food-catalogue management.

The drawer also shows the notification status as YES/NO with a message
(scheduled count, permission denied, or the error), updated after every
reschedule.

First launch shows an onboarding card instead of the app: the user enters
their name and picks a theme and accent colour. The profile is stored in
`settings` (so it travels with the backup) and the drawer greets them by
name afterwards. Pure helpers live in `src/profile.js`.

## 7. Test coverage

`tests/ui.test.mjs` covers the store, router, formatting, every view
model against the fixture, HTML escaping, and the demo adapter's
in-memory writes. Nothing in `render.js` depends on a browser, so the
same tests run in CI with `node --test`.

`tests/repository-contract.test.mjs` runs the shared read interface
against **both** adapters (SQLite repository and demo repository) and
requires identical results. It already caught two drifts (archived task
filtering and missing join fields), which is exactly why the preview is
not allowed to be a separate implementation of the data rules.

`tests/legacy.test.mjs` covers the live adapter with an injected `fetch`:
the request envelope (`text/plain`, `dd-MMM-yyyy` date, action/data),
error handling (API error, HTTP error, HTML instead of JSON), the
`load` → repository mapping (tasks, submissions, health, notes, streak,
food, nutrition, calendar, countdowns, aims, time skips), and the write
payloads (`save-tracker` sends the whole day, `save-health-habits`,
`save-notes`, `abandon-day`).

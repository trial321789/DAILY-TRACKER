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
  demo-repository.js  in-memory adapter over the fixture (preview only)
```

Data flows one way:

```
repository (SQLite or demo) ──► view-model ──► render ──► innerHTML
        ▲                                                │
        └──────────── delegated events (data-action) ────┘
```

- **View models never touch the DOM.** They are tested in Node against
  the migrated fixture.
- **Renderers never read the database.** They only interpolate a view
  model, and every value is escaped.
- **The repository interface is the seam.** Production uses
  `createRepository()` from `src/data/repository.js`; the preview uses
  `createDemoRepository()` over `importBundle(fixture)`. Same reads, so
  the same views drive both.

## 2. Why not a framework now

- Zero dependencies keeps the migration tool and the tests runnable
  with no install step.
- The UI is being rebuilt against a data layer that is still settling;
  a framework would add a second migration on top of the first.
- Web Components (custom elements + shadow-free templates) are the
  planned wrapper once screens stabilise. If the app grows past ~15
  screens, the roadmap's fallback is Svelte.

## 3. Routing and state

- Routes are `#routine`, `#health/2026-12-10`, … (`#tab/date`).
  `parseRoute` validates the tab against `TABS` and the date with
  `isISO`; anything invalid falls back rather than throwing.
- The store is a single object (`route`, `repo`, `ready`, `revision`).
  `set()` merges a patch, ignores empty patches, and notifies once.
- After an in-memory write, `app.js` bumps `revision` so the view
  re-renders. The SQLite repository will be synchronous in the same way;
  async drivers can return promises without changing the views.

## 4. Preview vs product

| | Preview (`src/ui/`) | Product |
|---|---|---|
| Data | fixture JSON via `fetch` | SQLite via `createRepository()` |
| Persistence | none (in-memory writes) | database file |
| Writes | `saveEntry`, `abandonDay`, `saveHealth`, `saveNotes` | full repository API |
| Purpose | visual/behaviour check | actual app |

The preview is explicitly not shipped and not tested for persistence;
`demo-repository.js` says so at the top. It exists so the UI can be
checked without a browser SQLite driver.

## 5. Running it

```powershell
node tools/serve.mjs          # or: npm run serve
# open http://localhost:8787/src/ui/
```

The server is zero-dependency and serves the repo root (so the UI can
load modules and the fixture). It only allows GET/HEAD and refuses
paths outside the root.

## 6. What this slice covers

| Screen | Status |
|---|---|
| App shell, tab bar, hash routing, date picker | done |
| Routine | done (grouped tasks, status cycling, abandon banner, streak) |
| Health | done (habits with targets, activity stats) |
| Food | done (meals, per-meal totals, stored/computed nutrition) |
| Notes | done (categories, prefix statuses, progress) |
| Reminders | done (upcoming/past, relative days, recurrence hint) |
| Countdown | done (days left, past deadlines) |
| Aims | done (countdown link, entries) |
| Dashboard | done (streak, completion by head, nutrition, health, notes) |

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

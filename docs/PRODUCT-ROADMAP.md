# Product Roadmap — LifeOS Tracker

> From a single-user Apps Script app to a sellable product.
> Phases 0 and the schema/migration/domain part of Phase 1 are complete
> (see `README.md` and `docs/SCHEMA.md`). This document is the plan for
> the rest of Phases 1–7 and the decisions that gate them.

---

## 1. Where we are

The current app is genuinely useful and genuinely unshippable:

| Strength | Blocker |
|---|---|
| Deep, opinionated feature set (8 tabs) | All data lives in one user's Google Sheet |
| Real daily use for months | Endpoint is public and anonymous |
| Zero-infrastructure cost | No offline mode, no install story, no accounts |
| Fast to iterate (`changes.txt` pipeline) | Single 9.8k-line HTML file, 4.6k-line backend |
| | No tests, no types, no migrations |

Phase 0 fixed the *process* (git baseline, tests, contract guard, docs,
pipeline path bugs). It did not change runtime behaviour.

---

## 2. Route

**Local-first PWA + SQLite, wrapped with Capacitor.** Not a rewrite of
the feature set — a re-hosting of it.

```
┌──────────────────────────────────────────────┐
│  UI (existing screens, rebuilt as components)│
├──────────────────────────────────────────────┤
│  Domain layer  (pure JS, tested)             │
│  datetime · streaks · nutrition · schedule   │
├──────────────────────────────────────────────┤
│  Repository  (one interface, two impls)      │
│  SQLite (device)        Supabase (sync)      │
└──────────────────────────────────────────────┘
```

Why this and not the alternatives:

| Option | Verdict |
|---|---|
| Keep Apps Script, add auth | Cheap, but every user needs a Google account and the app dies at 6 min/execution. Not sellable. |
| Rewrite as a hosted web app + Postgres | Works, but forces online-only and adds server cost before revenue. |
| **Local-first + optional sync** | Offline by default, no server cost for non-syncing users, App Store / Play Store distribution via Capacitor, same codebase for web. **Chosen.** |

---

## 3. Phases

### Phase 0 — Stabilise (done)

Exit criteria, all met:

- [x] Git repo + `v0-personal` baseline tag.
- [x] `apply_changes.py` no longer depends on a hardcoded path.
- [x] Data inventory of all 15 sheets + 4 calendars.
- [x] API contract documented and machine-checked (35 backend actions).
- [x] Canonical date/time module with 17 tests.
- [x] Static performance baseline with a reproducible script.
- [x] `clasp push` restricted to the 3 deployable files.

### Phase 1 — Domain extraction + local database (schema/migration/domain done)

Goal: the same features, running on SQLite, with the UI still able to
talk to the old backend during the transition.

Done:

1. [x] Define the v1 schema — `src/data/schema.sql`, documented in
   `docs/SCHEMA.md`; all 15 legacy sheets mapped, plus `settings`.
2. [x] Migration: Sheets → JSON → SQLite. `tools/appsscript/export.gs`
   produces the bundle; `tools/migrate.mjs` writes the DB, rejects to
   `migration/rejects.csv`, and a parity report.
3. [x] Domain layer as pure modules in `src/domain/` — schedule/legacy
   week parity, completion, streaks, nutrition, burn, food slots, notes.
   Ported from the legacy algorithms and locked by tests.
4. [x] `Repository` data API over SQLite (`src/data/repository.js`) —
   driver-agnostic: settings, tasks, tracker, health, notes, food,
   nutrition, work, aims, calendar, time skips, streak, day/dashboard
   aggregates and export. It needs only `prepare/exec`, so the same code
   runs on `node:sqlite`, wa-sqlite and Capacitor SQLite. Wiring the
   runtime driver into the UI is the remaining bridge.
5. [x] Import/export path: `tools/appsscript/export.gs` +
   `tools/migrate.mjs` in, and `src/data/export.js` back out to the
   legacy bundle. The author can keep using the old app until the new
   one reaches parity.

Exit (partially verified): the migration loads a real export, passes six
database invariants, and reproduces dashboard completion/streak from the
migrated data. "Four sample weeks shown in the new UI" waits on Phase 2,
because there is no new UI yet.

**Decision gate:** SQLite driver choice (Capacitor SQLite vs.
wa-sqlite + OPFS). Default: Capacitor SQLite on device, OPFS in browser.
`node:sqlite` is used for the CLI/tests so the migration itself has zero
dependencies.

### Phase 2 — UI rebuild

Goal: same information architecture, maintainable components.

1. Choose the stack. Default: **vanilla Web Components + a tiny store**,
   to avoid a framework migration on top of a data migration. If the UI
   grows past ~15 screens, revisit (Svelte is the fallback).
2. Rebuild tab by tab, highest-value first: Routine → Dashboard →
   Health → Food → Notes → Reminders → Countdown → Transform.
3. Keep the current CSS tokens; the visual language is a selling point.
4. Replace `.innerHTML` renders with targeted updates where it matters
   (long lists), keep it elsewhere.

Exit: feature parity checklist signed off; no screen regressions in a
side-by-side test.

Progress (first slice): design tokens extracted; framework-free shell
with store + hash router; all eight tabs render from the shared view
models (Routine, Health, Food, Notes, Reminders, Countdown, Aims,
Dashboard); in-memory preview adapter; live adapter over the existing
Apps Script backend; Capacitor Android project with a SQLite
hydrate/write-through bridge (`docs/UI-ARCHITECTURE.md`,
`docs/CAPACITOR.md`). Remaining: build/install the APK on a machine with
JDK 21 + Android SDK, finish parity gaps (time skips, work plan, food
catalogue, settings), and the PWA shell.

### Phase 3 — Accounts + sync (optional per user)

Goal: multi-device for people who want it; local-only remains valid.

1. Supabase (Postgres + Auth + RLS). One row owner per user.
2. Sync model: per-entity `updated_at` + `deleted_at` tombstones;
   last-write-wins per field with a conflict log the user can inspect.
3. Sync queue in the client: writes are local, then pushed; failures
   retry with backoff and never block the UI.
4. Migration: existing local-only users can "create account and upload".

Exit: two devices converge after offline edits; conflict log shows
nothing unexplained over a 2-week dogfood period.

**Decision gate:** free tier includes sync or not. Default: sync is the
paid feature, because it is the only one with ongoing server cost.

### Phase 4 — Distribution

1. Capacitor wrap: Android first (existing APK audience), then iOS.
2. PWA install path for desktop.
3. Store assets, privacy policy, data-deletion flow (required by both
   stores if accounts exist).
4. Crash reporting (Sentry) and a privacy-respecting analytics minimum.

Exit: installable on a clean device, no Google account required,
uninstall removes all local data.

### Phase 5 — Monetisation

1. RevenueCat in front of StoreKit/Play Billing (mobile), Stripe for web.
2. Trial: 14 days of full features, then read-only until purchase —
   never delete or hide the user's own data.
3. Pricing hypothesis (validate before building paywalls):

| Tier | Price | Includes |
|---|---|---|
| Free | ₹0 | All tabs, local-only, 1 device, export always allowed |
| Pro | ₹299/mo or ₹2,499/yr | Sync across devices, backups, widgets, themes |
| Lifetime | ₹5,999 once | Pro features forever, fair-use sync |

4. Hard rule: **export is never paywalled.** It is the trust anchor.

### Phase 6 — Differentiation

Only after the core is stable. Candidates, in order of evidence:

1. **Insights** — weekly narrative from existing data ("you complete
   morning tasks 40% more on days you log water before 9am").
2. **Widgets** — today's checklist and streak on the home screen.
3. **Templates** — shareable tracker setups (student, fitness, office).
4. **Importers** — Notion, Todoist, Google Sheets.
5. **Household** — shared reminders/countdowns for a family.

### Phase 7 — Platform hygiene

Backups with restore, schema migrations with rollback, data export in
open formats, accessibility pass, localisation (the UI is English-only
today; the author's audience is likely Tamil/English).

---

## 4. Sequencing logic

```
Phase 0 ──► Phase 1 ──► Phase 2 ──► Phase 4 ──► Phase 5
                │                       ▲
                └──────► Phase 3 ───────┘
                                │
                                └──► Phase 6 ──► Phase 7
```

- Phase 3 can run in parallel with Phase 2 **only after** the schema is
  frozen in Phase 1.
- Phase 5 must not start before Phase 4: you cannot charge for an app
  people cannot install.
- Phase 6 is deliberately last; adding features before the data layer
  is stable multiplies migration work.

---

## 5. Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Migration loses or mangles a date | High | High | `parseDMY` rejects rather than guesses; rejects file; 5-point parity check in `DATE-FORMATS.md` §5 |
| Two write paths (old app + new app) diverge during transition | High | Medium | Freeze the old app to read-only for the author once Phase 2 parity is reached |
| Scope creep before revenue | High | High | Phase gates above; no Phase 6 work before Phase 5 ships |
| Store rejection over account deletion / privacy | Medium | High | Build deletion + privacy policy in Phase 4, not after |
| Sync conflicts destroy data | Medium | High | Tombstones + conflict log + "never delete silently" rule |
| Apps Script quota/cold start ruins early reviews | Medium | Medium | Local-first means the product never calls Apps Script |
| Timezone bugs resurface in the rewrite | Medium | Medium | All new code goes through `src/core/datetime.js`; lint bans `new Date(string)` |
| Solo-maintainer bus factor | Certain | High | Docs + tests + one-command verify, all in Phase 0 |

---

## 6. Scope guard

Phase 0 deliberately did not:

- change `index.html` or `Code.js` behaviour — the live app still works
  exactly as before;
- push to GitHub or clasp;
- add a dependency to `package.json`;
- lock Phase 2's UI framework.

Phase 1 deliberately did not:

- wire a runtime SQLite driver into the UI (the repository API and Node
  driver are done);
- add tombstones/sync (Phase 3);
- touch the live app.

---

## 7. Next action

Start Phase 2 with the repository interface and one vertical slice
(Routine tab) rather than all eight tabs. A real export already
round-trips with matching numbers; the remaining risk is the runtime
driver, so prove it on one screen before rebuilding the rest.

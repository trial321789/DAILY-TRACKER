# LifeOS Tracker

A personal life tracker (routine, health, food, notes, reminders,
countdowns, goals) that runs as a single HTML page against a Google
Apps Script backend and a Google Spreadsheet.

**Status: Phase 0 complete.** The app is being productised into a
standalone, offlinable, sellable app. Nothing about the running app has
changed yet — Phase 0 added tests, docs, tooling and one bug fix to the
local change pipeline.

---

## Repository layout

```
index.html            Live frontend: 8 tabs, all CSS + JS inline
Code.js               Apps Script backend: API, Sheets, Calendar
appsscript.json       Apps Script manifest (Asia/Kolkata)
.clasp.json           Bound script id (do not commit credentials)
.claspignore          Restricts clasp push to the 3 deployable files
changes.txt           FIND/REPLACE blocks consumed by apply_changes.py
apply_changes.py      Applies changes.txt, backs up, optionally commits/pushes
run.bat               Windows one-click: dry-run → apply → GitHub → clasp

src/core/             New product code (no dependencies)
  datetime.js         Canonical date/time layer (pure, tested)
tests/                Node built-in test runner, no npm install
  datetime.test.mjs
  contract.test.mjs
tools/
  check-contract.mjs  Static frontend↔backend API drift checker
  perf-baseline.mjs   Size / shape / throughput measurements
docs/                 See the index at the bottom
```

Ignored: `.backups/`, `.env`, `.clasprc.json`, `migration/`, `exports/`,
`node_modules/`, `dist/`.

---

## Requirements

- **Node ≥ 20** (tested on v24.21.0). No `npm install` needed — there
  are no dependencies.
- **Python 3.10+** for `apply_changes.py` (tested on 3.13.3).
- **clasp** only if you intend to deploy.

> On Windows, `npm.ps1` may be blocked by the PowerShell execution
> policy. Nothing here requires npm; call `node` directly.

---

## Verify the repo

```powershell
node tools/check-contract.mjs   # frontend/backend actions agree
node --test                     # all tests
node tools/perf-baseline.mjs    # size + shape baseline
```

Expected contract output: `RESULT: PASS (0 errors, 2 warnings)` — the
warnings are intentional (see below).

`node --test` runs 21 tests: 17 for the date layer, 4 for the contract.

---

## Changing the live app

The established workflow is unchanged:

1. Write `FIND:` / `REPLACE:` blocks into `changes.txt`.
2. `run.bat` (or `python apply_changes.py --dry-run` first).

`apply_changes.py` now:

- resolves `changes.txt`, `.backups/` and `FILE:` targets relative to
  **its own directory**, not the shell's working directory;
- accepts `--changes-file` and the `CHANGES_FILE` / `BACKUP_DIR`
  environment variables;
- exits non-zero if any block fails to match, so `run.bat` stops
  **before** `clasp push` instead of silently deploying a half-applied
  change;
- writes UTF-8 output so emoji progress lines cannot crash on a cp1252
  Windows console.

```powershell
python apply_changes.py --dry-run
python apply_changes.py                 # apply only
python apply_changes.py --push          # apply + commit + push to GitHub
python apply_changes.py --file index.html
python apply_changes.py --changes-file path\to\other.txt
```

`--push` needs a GitHub token. Copy `.env.example` to `.env` and fill in
`GITHUB_USERNAME` / `GITHUB_TOKEN`. `.env` is git-ignored.

The checked-in `changes.txt` describes edits that are **already applied**
to `index.html`, so `--dry-run` reports `NOT FOUND` and exits 1. That is
correct behaviour — it is a history file, not a pending queue. Replace
its contents with fresh blocks before running `run.bat`.

> **Phase 0 rule:** do not push to GitHub or clasp until the product
> branch is cut. The baseline is recoverable via the `v0-personal` tag.

---

## Deployment facts

| Item | Value |
|---|---|
| Frontend | `index.html` (GitHub Pages) and/or the APK WebView |
| Backend | Apps Script web app, `USER_DEPLOYING` / `ANYONE_ANONYMOUS` |
| Database | Google Spreadsheet bound to the script |
| Timezone | `Asia/Kolkata` |
| `clasp push` scope | `Code.js`, `index.html`, `appsscript.json` only |

The anonymous deployment is acceptable for a single-user personal app.
It is **not** acceptable for the product; Phase 3 replaces it with real
auth. The contract checker warns about it on every run on purpose.

---

## Known issues carried into Phase 1

These are documented, not fixed, so the live app stays stable.

1. `ensure-today-column` is called by a UI button but has **no backend
   `case`** — the button always fails. Allow-listed in the contract
   checker.
2. UI advertises health targets 27/9/2/2/2; `saveMicroHabits()` hard-codes
   12/15/2/2/2. The UI and the stored data disagree.
3. `WORK_REPORT_OPTIONS` is duplicated in `Code.js` and `index.html`;
   same items, different order. The checker enforces set equality.
4. Calendar sync runs on every POST, including unrelated saves.
5. `new Date('dd-MMM-yyyy')` is used in ~150 places; it depends on the
   host engine's non-standard parser.
6. `save-calendar-items` clears and rewrites the whole sheet from client
   state — a stale client can wipe the list.
7. No service worker, no manifest, no IndexedDB: no offline mode.
8. `HEALTH_LOG` grows without bound.

Full detail: `docs/DATA-INVENTORY.md` §6 and `docs/DATE-FORMATS.md` §4.

---

## Documentation index

| Document | Purpose |
|---|---|
| `docs/DATA-INVENTORY.md` | Every sheet, column, storage layer and data-quality issue. The migration input. |
| `docs/API-CONTRACT.md` | All 35 actions, request/response shapes, caching, failure modes. |
| `docs/DATE-FORMATS.md` | Accepted formats, legacy semantics to preserve, the 10 known date defects, migration mapping. |
| `docs/PERFORMANCE-BASELINE.md` | Measured sizes/counts, where latency comes from, prioritised fixes, product budgets. |
| `docs/PRODUCT-ROADMAP.md` | Phase 1–7 plan, decision gates, pricing hypothesis, risks. |

---

## Phase 0 checklist

- [x] Git repo initialised, original state tagged `v0-personal`.
- [x] Change pipeline no longer uses a hardcoded absolute path.
- [x] Pipeline fails loudly and stops before deploy.
- [x] `src/core/datetime.js` — canonical, pure, 17 tests.
- [x] Contract checker + 4 tests, `WORK_REPORT_OPTIONS` guarded.
- [x] `.claspignore` prevents tooling files reaching Apps Script.
- [x] Data inventory, API contract, date spec, perf baseline, roadmap.
- [x] `package.json` scripts with zero dependencies.
- [x] No behaviour change to the live app; nothing pushed.

Next: Phase 1 — schema + exporter + domain layer
(`docs/PRODUCT-ROADMAP.md` §3).

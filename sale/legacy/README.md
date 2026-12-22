# Legacy Apps Script app

The original single-page tracker (`index.html` + `Code.js`), its clasp
deploy files and the `apply_changes.py` / `changes.txt` pipeline live
here. The current product is in `../src` (web UI) and `../android`
(Capacitor app) - you normally never need this folder.

Deploying the old web app (only if you still need it):

```
cd legacy
python apply_changes.py --dry-run
run.bat
```

`.clasp.json`, `.claspignore` and `appsscript.json` belong to clasp and
must stay next to `Code.js` and `index.html`.

`node tools/check-contract.mjs` and `node tools/perf-baseline.mjs` from
the repo root still read these files.

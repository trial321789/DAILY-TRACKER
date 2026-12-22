# Daily Tracker

Two apps, one repo:

| Folder | App | Package |
|---|---|---|
| `personal/` | The author's own Daily Tracker (real data, self-updates) | `com.lifeos.tracker` |
| `sale/` | The sale copy - same app, starter data, ads/premium off | `com.lifeos.tracker.sale` |

Both are complete Capacitor Android projects and share the same source
lineage: `sale/` is a copy of `personal/` with its own package id,
starter seed and configuration. They can be installed side by side.

```powershell
cd personal      # or: cd sale
node --test                  # tests
node tools/serve.mjs         # browser preview
npm run build:web            # web bundle -> dist/
npx cap sync android
.\android\gradlew.bat assembleDebug
```

- The personal app keeps its own data (`personal/src/ui/seed.json` is
  git-ignored); the sale app ships generic starter data
  (`sale/src/ui/seed.json`, committed).
- Ads and premium are placeholders in the sale copy - see
  `sale/sale.config.json` and `docs/SALE-PLAN.md`.
- The tutorial is shared: menu → Help / Tutorial in both apps.

Signing keys, backups and exports are never committed. See
`personal/docs/DISTRIBUTION.md` for the signing and Google OAuth setup.

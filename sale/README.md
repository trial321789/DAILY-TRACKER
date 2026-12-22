# Daily Tracker - sale copy

The sale version of Daily Tracker. Same app as `../personal`, with its
own identity and clean starter data:

- **Package:** `com.lifeos.tracker.sale` (installs next to the personal app)
- **Starter data:** `src/ui/seed.json` - a common To Do list and food
  catalogue, no personal entries. Used on first launch only.
- **Ads / premium:** placeholders, switched off (`sale.config.json`)
- **Self-update:** disabled in this flavor; the updater only runs in the
  personal build (`src/updater.js`)

```powershell
node --test                 # tests
node tools/serve.mjs        # preview
npm run build:web           # -> dist/ (flavor sale)
npx cap sync android
.\android\gradlew.bat assembleDebug
```

Signing, store accounts and the commercial plan: `docs/SALE-PLAN.md`
and `docs/DISTRIBUTION.md`.

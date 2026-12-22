# Sale Daily Tracker

The sale copy of **Daily Tracker**, kept in this repo for identification
and development. It is the same app as the personal one (same name on the
phone), built from the shared source in `src/` - not a duplicated
codebase - with sale-only data and configuration:

```
sale/
  sale.config.json   sale identity, and the ads/premium placeholders
  seed.json          starter data: a common To Do list + food catalogue
```

## What is different from the personal app

- **Starter data** (`seed.json`) is generic - wake up, exercise, deep
  work, walk, dinner - with no personal entries, history, notes,
  reminders or aims. It is used on first launch only.
- **Package id** is `com.lifeos.tracker.sale` so both copies can be
  installed side by side.
- **Ads and premium are placeholders** (`enabled: false`). Nothing is
  shown or charged until the AdMob and billing ids exist. See
  `docs/SALE-PLAN.md` for the full commercial plan.

The tutorial (menu → Help / Tutorial) is shared with the personal app.

## Build

```powershell
npm run build:sale      # src/ + sale/seed.json -> dist-sale/
```

`dist-sale/` is a normal Capacitor web directory: point a sale Android
project at it (or `android` with a different applicationId), then sign it
with the sale keystore - never the personal one.

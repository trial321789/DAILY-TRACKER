# Sale plan (freemium version)

The commercial version of Daily Tracker, built in a **separate account and
repository** from the personal one. This document is the shared plan; the
personal repo stays ad-free and is never listed in a store.

## Account split

| | Personal | Sale |
|---|---|---|
| Repo / account | `trial321789/DAILY-TRACKER` (this one) | a separate account + repo |
| Ads / billing | none, ever | AdMob + billing |
| Signing key | local `daily-tracker.keystore` | its own release keystore |
| Distribution | self-update APK | store(s) + direct |

## Product model

- **Free tier**: the app with limits - for example 3 reminders, a capped
  number of notifications per day, no voice reminders, basic widgets.
- **Ads**: one banner at the bottom of the free tier only. It must never
  cover the Dismiss / Save buttons.
- **Premium unlock** (the real earner): one-time or subscription, removes
  ads and the limits.
- **Rewarded ad**: "watch to unlock premium for 30 minutes" - a standard
  AdMob rewarded video, not a "playable" ad.
- **Limits must be visible**: show the limit and a friendly upgrade row,
  never a silent failure.

Pricing hypothesis: one-time ₹199–₹399, or ₹99/month, plus a lifetime tier.
Validate with real users before fixing it.

## Identity and licensing

- **Google sign-in** is the user identity (`email` = key for the account,
  cloud backup and licence lookup).
- **Google sign-in is NOT proof of payment.** On Play, the purchase must
  be verified with **Play Billing** (`queryPurchases` / server
  verification). Outside Play, use your own gateway (Stripe/Razorpay) and
  check the licence server-side or in a signed receipt file.
- Cache the entitlement locally so the app works offline; re-check when
  online.

## Requirements checklist

**Owner provides**
- [ ] Sale account + repo (or folder) and a workspace for the agent
- [ ] AdMob account: app ID, banner ad unit, rewarded ad unit
- [ ] Google Cloud OAuth client (Android: package name + SHA-1)
- [ ] Play Console ($25) or an alternative store account
- [ ] Billing products (`premium`, `premium_monthly`) or a Stripe/Razorpay account
- [ ] Privacy policy URL + support email
- [ ] A new release keystore for the sale app
- [ ] Price + free-tier limit decisions

**Build work**
- Entitlement module (`premium` state, limits table, upgrade prompts)
- Rewarded-ad temporary unlock timer
- Ad banner bridge (native AdMob plugin) with a stub mode for testing
- Billing bridge + licence check tied to the Google account
- Store flavour/config, privacy + terms screens, delete-account option
- Tests for all pure logic

## Roadmap and estimates

| Phase | Work | Estimate |
|---|---|---|
| 1 | Premium/limits/timer modules + tests | 1–2 h |
| 2 | Ad + billing bridge in stub mode | 2–3 h |
| 3 | Google sign-in + licence wiring | 1–2 h |
| 4 | Store config, policies, docs | 2 h |
| **MVP** | | **~1–2 focused days** |
| Then | store review, approvals | days–weeks (external) |

## Revenue reality (2026, Indian eCPMs)

| Format | India eCPM | US/EU |
|---|---|---|
| Banner | $0.10–0.40 | $0.40–1.50 |
| Interstitial | $0.50–2 | $2–6 |
| Rewarded | $1–4 | $5–15 |

- 100 daily users, 10 banner views each ≈ **$7/month**.
- 1,000 daily users ≈ **$75/month** from banners.
- Premium converts far better per user than ads: a 2–5% conversion at ₹199
  beats ad income at small scale.

## Costs

| Item | Cost |
|---|---|
| Play Console / 2027 verification account | $25 one-time |
| AdMob, OAuth, GitHub | free |
| Domain (optional) | ~$10/year |
| Payment gateway | 2–3% per sale |
| Play Billing cut | 15–30% |
| Tax | income tax; GST may apply |

## Distribution options

- **Uptodown / APKPure**: free, no revenue share, your own ads/payments.
- **Aptoide**: 75% base (up to 93% with boost, 90% direct-to-consumer).
- **Samsung Galaxy Store**: 80/20, Samsung Checkout.
- **Huawei AppGallery**: needs HMS Core instead of Google services.
- **F-Droid**: not possible (no ad/Play SDKs allowed).
- **Own site / GitHub Releases**: full control, own gateway.
- **Google Play**: best discovery + trust, but Play Billing is mandatory.
- 2027: Android developer verification means public installs need a
  registered developer ($25 or the free 50-device account).

## Safety

**Users**: privacy policy, DPDP/GDPR consent, no dark patterns, ads never
block actions, delete-my-data option, no card data stored.

**Owner**: 2FA on Google/GitHub/payment accounts, keystore + passwords in a
safe place, no personal data in public repos, terms/refund policy, licence
checks so a copied APK cannot unlock premium forever, personal build kept
separate.

## Next step

Create the sale repo, provide the accounts/list from the checklist, and the
agent builds phases 1–4 there. Nothing in this personal repo changes.

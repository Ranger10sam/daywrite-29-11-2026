# DayWrite — a mood journal

The current MVP is a private journal for emotions, daily events and learnings: **Today · Logs · Insights · Settings**. Write or speak, optionally ask mood-aware AI to extract a reflection, review it, and save it under its timezone-aware calendar date. Insights revisits full days and offers optional completed-day AI recaps with a gentle next-day suggestion. Signed-in users with remote AI get automatic recaps by default (turn them off in Insights): they run at local midnight while the app is open, or catch up on the last 7 completed days the next time it opens. Failed recaps retry with backoff. Today logging, light/dark appearance and Sage are free; past-date logging and additional palettes require verified Pro. Future-date logging is blocked for everyone. Legacy goal, habit and roadmap screens remain inactive.

See [the journal MVP architecture and deployment notes](docs/journal-mvp.md). Journal pages are device-only in this version; existing account/build/service configuration remains in place. Historical documentation below describes the previous product and is retained for migration context.

---

# DayWrite — One Day Closer

An Android-first, local-first adaptive goal companion built with Expo SDK 58, React Native, Expo Router and strict TypeScript. Describe an ambition, review a roadmap, speak or type what happened, and confirm accurate progress without starting a timer.

This is an implementation in the supplied, initially empty repository. It is **unreleased**. Working local code and test results do not imply that Supabase, Google Play, Brevo, OpenAI, legal pages or a signed Android build have been deployed or verified.

The adaptive revamp includes reviewed activity capture, nested roadmaps, book positions and completed-book targets, habits, optional check-ins, capacity-aware guidance, corrections/undo, versioned migration and owner-isolated cloud sync. Existing session plans remain available. See [the architecture and evidence boundaries](docs/adaptive-revamp.md) and QA_CHECKLIST.md for what has actually been verified.

## Try the adaptive reading flow

1. Start the app and choose **Tell DayWrite**. In default local mock mode, try “I want to read twelve books next year.” Review and save the annual roadmap.
2. Open **Roadmap**, add a child goal, and enter the book title, total pages and optional starting page. Starting partway through does not create new activity.
3. Write “I read another eighteen pages of Atomic Habits”, or select your book as context. Review the extracted amount and optional habit links, then confirm.
4. “I’m on page 84 now” sets a position rather than adding 84 pages. Rereading records activity without advancing position. Explicitly finishing a book is separate from merely reaching its final page.
5. **Insights** provides recorded effort, separate outcomes, habit periods, suitable completion estimates, corrections and guarded undo. **Preferences** controls available time, optional check-in use, AI sharing, transcript retention and explicit roadmap cloud sync.

Local mock interpretation is a limited development rule set, clearly labeled; it is not a general offline AI model. General roadmap generation and multi-activity interpretation require `EXPO_PUBLIC_AI_MODE=remote`, enabled development Auth, configured Supabase, deployed `interpret-update`, and server-only provider configuration. Unsupported or ambiguous mock input remains editable and offers manual entry.

Android voice uses the OS speech recognition service after agreement and microphone permission. The OS provider may process audio remotely. DayWrite saves no raw audio; the editable transcript enters the same review flow. **Rebuild the native development client for this revamp**, since its microphone permission and Kotlin module changed. Web supports typing/keyboard dictation and clearly reports in-app voice as unavailable.

Data upgrades from v1 to v2 without resetting journeys, progress, notes, owners or the legacy outbox. New backups are v2; v1 backups remain importable. Older app versions cannot open the newer native database safely. Keep an exported backup before upgrading across PCs. Git transfers source, not your device database.

## Run locally

To create the accounts and fill every `.env`/`.env.server` value from scratch, and to make the app Play Store upload ready, follow the step-by-step [environment and Play Store setup guide](docs/env-and-play-store-setup.md). For real OpenAI, Brevo email, Google Play license-test purchases and two-device testing, follow the complete [end-to-end setup guide](docs/end-to-end-testing.md). Use `npm run dev:local` for guest/mock work and `npm run dev:e2e` for real Auth/AI. Private credentials belong in `.env.server` and Supabase secrets; the app `.env` contains only public configuration. The Google Play integration is direct; no RevenueCat SDK/account is required.

### Development without login (default)

On any PC with Node 24 LTS and Git:

```powershell
git clone --branch develop https://github.com/Ranger10sam/daywrite-29-11-2026.git
cd daywrite-29-11-2026
npm ci
npm run setup:dev
npm run dev
```

`setup:dev` and `dev` create a gitignored `.env` from `.env.example` only if it is missing. They never overwrite your settings. The committed example is the portable setup; personal `.env` files and credentials are not pushed to GitHub.

```env
EXPO_PUBLIC_DEV_AUTH_ENABLED=false
EXPO_PUBLIC_AI_MODE=mock
```

With these defaults a development bundle opens the local device space, does not restore a cloud login, hides the login entry, and uses deterministic planning. No email, Supabase account, or provider key is required. This does not grant Pro or bypass server permissions. Release builds ignore the development authentication bypass.

To test real Google sign-in, cloud sync or purchases in development, set `EXPO_PUBLIC_DEV_AUTH_ENABLED=true`, fill in your development Supabase/public SDK configuration, and restart with `npm run dev -- --clear`. Your guest/device data and each signed-in account remain separate; export/import if you intentionally want to move goals between them. Enable Google and disable Email in that project's Auth provider settings; follow the end-to-end guide for the Google Web OAuth client.

### Test on a physical Android device

Install a DayWrite **development build** once; Expo Go cannot load this app's SQLCipher configuration or its custom native widgets. Choose either:

- **Local build, no Expo account required:** install Android Studio/SDK and the compatible Java toolchain, enable USB debugging on your phone, connect and authorize it, then run `npm run dev:android`. This builds and installs the app on the selected device and starts Metro.
- **Cloud build:** configure the owner's EAS project with `npx eas-cli@27.11.0 login` and `npx eas-cli@27.11.0 init`, then run `npm run dev:build:android`. This requires an Expo account. Download and install the generated development APK; this workspace has not produced that native APK yet.

After installation, use `npm run dev` for normal daily work. Keep phone and PC on the same Wi-Fi and scan Metro's QR code using the development build/camera. If LAN is blocked, `npm run dev -- --tunnel` is an optional alternative requiring Expo's tunnel dependency and network access. Rebuild the native client after native dependency or app-config changes. You can reuse the installed client with a different PC when the native dependencies/configuration are unchanged.

`master` is the shared baseline; continue work on `develop`. Commit and push source changes from one PC, then `git pull --ff-only` on the other. Install dependencies again with `npm ci` after the lockfile changes. Git transfers the source, not the phone's local goal database; transfer that through the app's backup import/export or configured cloud sync.

References: [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/), [connecting an installed development build](https://docs.expo.dev/develop/development-builds/use-development-builds/).

Use Node **24 LTS** (see `.nvmrc`); the host's Node 25 is outside the current Expo engine range. Dependencies are pinned by `package-lock.json`.

```powershell
npm ci
Copy-Item .env.example .env
npm run web
```

No credentials are needed for device-only journeys, deterministic planning, progress, notes, Rescue Mode, calendar and insights. New installs start with onboarding, not fabricated goal history. The browser preview uses localStorage; Android uses Expo SQLite. Changes are saved after a storage commit. The initial planner transparently identifies rule-based output.

For Android, install Android Studio/SDK and Java compatible with the selected Expo toolchain, attach a device or launch an emulator, then:

```powershell
npm run android
```

Native widgets, SecureStore, notifications, Google Play Billing and achievement PNG sharing require a **development or release build**. Expo Go is not the verification environment for these features.

## Implemented flows

- Four tabs: Today, Journeys, Insights and Profile; calendar, mission, journey, rescue, subscription and settings routes.
- Resumable onboarding and editable plan review, measurable custom units, milestones and four active Free journeys.
- Daily/weekday/every-N/weekly-frequency/custom-date schedules, date ranges, rest days, breaks and explicit timezone. Calendar selection can materialize valid sessions beyond the initial seven.
- Start/pause/partial/complete/skip/reschedule mission actions, a stable occurrence identity and deduplicated progress history.
- Private searchable text notes, actual personal analytics, rule-based adaptations, explicit recovery proposals and guarded Undo.
- Owner-isolated local data, native SQLCipher configuration with a runtime cipher guard, transactional durable outbox, idempotent cloud operations, backoff and explicit mutable-record conflicts showing the latest edits.
- Google-only Supabase OAuth with PKCE, SecureStore session persistence, logout and recent-auth account deletion.
- Authenticated, schema-validated planning gateway with offline fallback, per-user/feature quotas, caching and a global daily AI reservation budget.
- Four persistent Android widgets and timezone/quiet-hour-aware reminders. Widget refresh timing is controlled by Android.
- Monthly/yearly Google Play offerings, actual localized prices/trials from Play, restore/manage controls and server-verified expiring Pro access.
- Optional account-bound Ed25519 tickets for up to 48 hours of verified offline Pro access; no local flag or backup can grant it.
- Pro themes and explicit Free editable selection after downgrade; no existing data is deleted on expiration.
- Reviewed achievement preview, native image share, portable JSON backups and password-protected authenticated encryption with import preview and deduplication.
- Optional, consent-aware PostHog with a strict property allowlist.

## Configuration and secret boundaries

Copy `.env.example`. All `EXPO_PUBLIC_` values are bundled into the app and must be safe to disclose. Never put an OpenAI/Brevo key, Google service-account key, Supabase service key or signing key there.

| Configuration | Purpose |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Cloud accounts and authenticated API access |
| `EXPO_PUBLIC_AI_MODE=mock` | Offline rule-based app planning; default |
| `EXPO_PUBLIC_AI_MODE=remote` | Call the authenticated gateway; keep conversational drafts/manual entry on failure |
| `AI_PROVIDER=mock` / `remote` | Server provider choice, independent of client mode |
| `AI_MODEL`, `AI_API_BASE_URL`, `OPENAI_API_KEY` | Server-only OpenAI-compatible gateway configuration |
| `AI_DAILY_TOKEN_BUDGET` | Server-wide daily reservation bound, in addition to per-user quotas |
| `EXPO_PUBLIC_GOOGLE_PLAY_PRODUCT_IDS`, `EXPO_PUBLIC_GOOGLE_PLAY_BASE_PLAN_IDS` | Google Play product/base-plan identifiers |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64`, `GOOGLE_PLAY_RTDN_*` | Server-only direct Google verification and signed lifecycle notifications |
| `EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY` | Bundled raw Ed25519 public key in 64 hexadecimal characters; verifies offline tickets |
| `OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8` | Server-only PKCS8 DER base64 signing key; generate using the owner-invoked script |
| `EXPO_PUBLIC_POSTHOG_KEY`, `EXPO_PUBLIC_POSTHOG_HOST` | Optional analytics, inactive until consent |
| `EXPO_PUBLIC_API_BASE_URL` | Reserved future API origin; current transport uses Supabase Functions |

`https://formabit.in/api` has not been configured or assumed to exist. Use the Supabase functions deployment until the owner provisions and verifies authenticated domain routing. Public policy source is in `web/`; the owner must review and deploy it before linking it from a public release.

See [backend setup](docs/backend.md) and [native setup](docs/native.md) for exact Supabase, Play, Brevo, webhook, email-link and device steps. See [architecture](ARCHITECTURE.md) for transaction, conflict and privacy boundaries.

## Checks

```powershell
npm run check
npm audit --audit-level=high
npx expo export --platform android --output-dir dist-android --max-workers 2
npx expo prebuild --platform android --no-install
npx --yes deno@2.9.6 task --config supabase/functions/deno.json check
npx --yes deno@2.9.6 task --config supabase/functions/deno.json test
npx --yes deno@2.9.6 task --config supabase/tests/deno.json smoke
npm run test:e2e
```

Vitest covers pure rules, real SQLite repository behavior and mocked mobile adapters. The PostgreSQL smoke harness runs the actual migration under isolated PostgreSQL WASM with Auth/role fixtures; it is not the deployed Supabase database. Full multiuser pgTAP tests are in `supabase/tests/rls.test.sql` and must run under the Supabase local/deployed test environment. Android Maestro smoke source is in `.maestro/`; device execution is a separate QA gate. Current observed evidence and incomplete work are in [TODO.md](TODO.md) and [QA_CHECKLIST.md](QA_CHECKLIST.md).

## Android builds

Package: `com.ranger10sam.daywritemobile`. EAS profiles are `development`, `preview` and `production`; production emits an AAB and `eas submit` targets the internal track as a draft. Set the owner’s EAS project ID (`extra.eas.projectId`) and credentials through EAS, use one upload key for every upload of the app (a new key is recommended, see [setup guide §5.4](docs/env-and-play-store-setup.md#54-create-a-new-upload-key)), and inspect the app version before release. Source version is 2.0.0 / `versionCode: 7` (above the previous POC's 1.2.1 / 6); seed EAS remote versioning at 7 or higher before production auto-increment. Local release builds sign with the upload key through user-level `DAYWRITE_UPLOAD_*` Gradle properties. See [Play signing and versions](docs/end-to-end-testing.md#play-signing-and-versions).

```powershell
npx eas-cli@27.11.0 login
npx eas-cli@27.11.0 init
npx eas-cli@27.11.0 build --platform android --profile development
npx eas-cli@27.11.0 build --platform android --profile preview
npx eas-cli@27.11.0 build --platform android --profile production
```

No signing secrets belong in the repository. No build has been uploaded to Google Play by this task.

## Known limits and required owner actions

1. Provision Supabase, run the real pgTAP suite, configure Google OAuth/redirects, deploy functions and exercise real sign-in/deletion/sync from two devices.
2. Configure the Play monthly/yearly products and eligible seven-day offer, direct Google subscription verification and authenticated RTDN. Test production-equivalent sandbox purchase, restore, renewal, cancellation, grace, refund, expiry and transfer. Sandbox entitlements cannot grant production server access.
3. Install/build/test on Android. Confirm widget launcher rendering and process-death/day-transition behavior, notification permissions/quiet hours/DST, native PNG sharing, keyboard/back behavior, font scaling and reduced motion. Measure startup, memory and frame timing on representative hardware.
4. Review and deploy policies at `formabit.in/privacy`, `/terms`, `/delete-account`, `/support`. Provide actual operator, jurisdiction, effective date, retention and support/deletion procedures. Review Data Safety and current Play requirements in the console.
5. Native persistence configures SQLCipher, supplies a device-bound secure key before any reads, and refuses to open if `PRAGMA cipher_version` is unavailable. This ordering and failure behavior are tested with a mocked native boundary; **actual native encryption is unverified until the Android build is tested**. Browser preview storage remains localStorage. OS backup is disabled to prevent restoring an encrypted DB without its key; use cloud sync or an exported backup for recovery. Earlier development `daywrite.db` files are preserved rather than silently migrated; export them with the earlier build and import into the encrypted build. Large histories still load as an owner snapshot and need profiling before scale.
6. Configure both signing key and bundled public key for offline Pro. Only a valid signature bound to the current account enables access, with a maximum 48-hour window capped by subscription expiry, expiry checks and local clock-rollback detection. Offline revocation may be delayed until the ticket expires. Without a valid ticket or live verification, paid access fails closed while saved progress stays available. Validate secure-cache restart and key rotation on Android. Production never issues positive sandbox tickets; sandbox E2E uses an explicitly configured isolated development backend described in docs/backend.md.
7. Widgets display persisted, generated missions; they do not indefinitely generate plans while the app never opens. Android can delay refreshes. Direct widget completion is intentionally not implemented without device verification.
8. Custom IANA schedule dates are preserved; Today combines date labels in the selected personal timezone. Traveling users with journeys in multiple timezones should review each journey's local schedule; instant-converted multi-zone agendas require additional device QA.
9. Source checks and JS bundling do not prove native compilation, signed AAB success, Play approval or production readiness. Follow [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md).

Support: [hello@formabit.in](mailto:hello@formabit.in). Fonts retain OFL notices under `assets/licenses/`; the DayWrite book/leaf brand artwork is original.

Dependency selection references: [Expo SDK compatibility](https://docs.expo.dev/versions/latest/), [Expo SDK 58](https://expo.dev/sdk/58). The installed compatibility map in `node_modules/expo/bundledNativeModules.json` was used when Expo's online compatibility lookup failed on the host certificate chain.

Revamp local checks (2026-11-30): 191 app tests, 3 Chrome browser scenarios, 14 backend tests and 61 PostgreSQL WASM assertions passed; TypeScript/lint/configuration passed. Android JavaScript/Hermes export passed (2,341 modules). Native compilation/device voice and deployed AI/cloud remain unverified.

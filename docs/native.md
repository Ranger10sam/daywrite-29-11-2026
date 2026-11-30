# Native services and remaining device checks

`src/services/auth` uses Supabase email/password, PKCE verification/reset links,
chunked native SecureStore session persistence, and foreground-only refresh.
Web preview sessions use browser sessionStorage. Register `daywrite://auth/callback`
in Supabase redirect URLs. A verification/reset link must open on the device that
started PKCE. Deletion invokes the authenticated server function and requires a
sign-in within the previous ten minutes. Switch the local store owner on every
identity change; guest data is not automatically uploaded into an account.

`src/services/billing` reads monthly/yearly offers directly from Google Play Billing
9.1.0. No price or trial is invented. Configure `daywrite_pro`, its `monthly` and
`yearly` base plans, optional trial offers, server service credentials and signed RTDN.
The authenticated server verifies and acknowledges purchases. See
[real-service setup](end-to-end-testing.md). Purchase callbacks never grant Pro;
the service refreshes authoritative server verification and reads the RLS-protected
entitlement row. A pending webhook can delay activation; use Restore/Refresh.
Expired/refunded/revoked/inactive rows deny Pro. Sandbox rows grant live Pro only
when the authenticated server's explicit development policy authorizes genuine
Play test purchases. Production server defaults reject sandbox rows, including
for development clients. Internal release builds may test against an isolated,
explicitly configured development backend. The development mock returns Free
and never unlocks Pro.

Optional signed offline access uses server-issued Ed25519 tickets with a
48-hour maximum lifetime, capped at subscription expiry. Configure the public
hex key in `EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY` and server-only PKCS8 key using
the documented key generator. The client verifies the exact signed bytes,
account, audience, version, timestamps and a persisted clock-rollback floor.
Only signed production tickets can grant offline Pro. Native SecureStore holds
the signed ticket separately from local data; exports/imports exclude it. A
newer verified denial cannot be replaced by an older response. Optional signing
failure does not bypass live server checks. Revocation may take up to 48 hours
to reach an offline device. Without configured signing keys, live verification
works and offline access fails closed. Secure local account context lets an
existing account's local space reopen when an expired JWT cannot refresh;
that context does not authorize cloud requests or grant entitlements.

`src/services/notifications` requests Android permission only on user request,
sets a normal-importance channel, and schedules actual generated occurrences.
Quiet hours, category preferences, IANA timezones and nonexistent DST times are
handled. Rest days create no reminder unless the user explicitly rescheduled an
occurrence there. Identifiers replace edits instead of duplicating notifications.
The bounded seven-day queue refreshes when app state changes; OS delivery is best
effort. No restricted exact-alarm permission, background phone monitoring or push
service is used. Notification opens resolve the stored deep link.

`modules/daywrite-widgets` is a local Android Expo module, automatically discovered
under the default `./modules` directory by Expo autolinking. It implements four
AppWidgetProvider receivers using Android RemoteViews: Today's Mission, Journey
Progress, Daily Overview, Pro Compact. Native private SharedPreferences holds a
validated, bounded snapshot without notes or credentials. Writes trigger updates;
30-minute Android periodic refreshes and date/time broadcasts render without a
running React Native process. Android may defer these updates. The app can follow
the system or use an explicit Light/Dark mode. Widget colors use Android's own
day/night resources, independently of the app setting; verify both modes on the
target launcher with widgets already pinned. Widgets deep link into the app;
completion is performed inside the app. Pro widget content checks the
server-validated expiry in the snapshot; it cannot grant application entitlements.
The app passes the user's selected journey ID to `buildWidgetSnapshot`. Clear
snapshots on sign-out, deletion, or account switching. Cached occurrence history
has a 250-mission bound; open Daywrite to generate later occurrences when the
planning horizon ends. Widget snapshots are private app storage, not encrypted
independently of Android filesystem encryption.

`src/services/backup/encrypted.ts` uses maintained noble implementations of
AES-256-GCM authenticated encryption and PBKDF2-SHA256 (600,000 iterations), a
fresh 128-bit salt and 96-bit nonce for every backup, and fixed authenticated
format metadata. Parameters and maximum import size are validated before key
derivation. Passwords are not stored. Key buffers are cleared after use; JavaScript
does not guarantee all temporary copies are erased. Core import still validates
the decrypted backup schema, previews changes and excludes paid entitlements.

`src/services/sharing` validates a user-previewed achievement payload without
notes. Android Canvas renders an original 1080 × 1350 PNG to the app cache for
Expo's native share sheet. Users can omit display name and progress; hidden
progress is omitted from both the image and fallback share text. Native image
rendering still needs visual verification on Android. The web preview fallback
shares text because native Canvas is Android-only.

PostHog is created only after analytics consent. Lifecycle autocapture, session
replay, feature-flag preloading and person profiles are disabled. A strict event
and property allowlist excludes goal text, journal text, emails, tokens and prompts.

## Required verification outside this workspace

On Windows, run `npx.cmd expo prebuild --platform android --no-install` from the
repository root to apply native configuration changes to an existing `android`
directory. Set `ANDROID_HOME` to your Android SDK before building; Expo prebuild
can regenerate `android` and remove its machine-local `local.properties`.
Expo configures CMake to shorten object paths for the Windows Ninja
shipped with the Android SDK and stages the app's autolinked C++ build in the
gitignored `.cxx` directory at the repository root. If Ninja still reports
`mkdir` or `Filename longer than 260 characters` errors, use a shorter checkout such as
`D:\dw`, and regenerate the native project there. Windows long-path support
alone is not sufficient for the older Ninja binary. When building only for an
x86_64 emulator, use `.\gradlew.bat :app:assembleDebug -PreactNativeArchitectures=x86_64`
from the `android` directory; omit that override for a multi-ABI build.

- Android SDK/Gradle release compilation and actual Expo local module autolinking.
- Add all four widgets on representative launchers; kill the app, cross local
  midnight, change timezone, edit selected journey, complete/reschedule a mission,
  expire Pro, sign out, and verify snapshots/links. No device success is claimed.
- Deny/allow notification permission; exercise quiet hours, rest days, DST,
  reboot, app updates, notification open links and OEM battery restrictions.
- Configure Supabase and test signup, email confirmation, refresh, recovery,
  multiple isolated users, sign-out and recent-login account deletion.
- Configure direct Google Play Billing; test eligible/ineligible trial, pending payment,
  cancellation, grace period, restore, refund, revoke and expiration in a Play
  internal testing build. Client unit tests are not real billing verification.
- Review and benchmark 600,000-iteration backup KDF on mid-range Android hardware.
  Do not lower security parameters based only on desktop performance.

## Local verification evidence

- `npm exec --package=node@24 -- npm test -- tests/native-services.test.ts`:
  10 tests passed in 6.44 seconds (2026-11-29). Covers encryption integrity,
  password rejection, authoritative entitlement rules, privacy allowlists,
  optional sharing redaction, quiet hours, IANA timezone conversion, DST gaps,
  completed occurrences and notification opt-out. These are JavaScript unit tests.
- Running `tests/native-services.test.ts tests/native-adapters.test.ts` together:
  13 tests passed across two files in 15.84 seconds (2026-11-29). The additional
  mocked-SDK integration checks exercise reminder cancellation during logout,
  widget snapshot replacement across account changes and private data projection.
  A mocked platform test does not verify actual Android delivery or rendering.
- Expo autolinking `search --platform android` discovered `daywrite-widgets`
  as a local module and found `DaywriteWidgetsModule`.
- All nine native manifest/resource XML files parsed successfully using the
  platform XML parser. Original icon PNG was visually inspected.
- TypeScript found no errors in these adapters after checking actual installed
  RevenueCat 12, Supabase, Expo 58 and noble 2 declarations. Full application
  typecheck status is maintained in the root tracker.
- No Android Gradle compilation, device behavior or Google Play transaction
  success is asserted by these local checks.
- After adding Unicode-safe secure session storage, genuine server sandbox
  policy checks and signed offline access, the four native/client test files
  passed 27 tests in 9.31 seconds on Node 24 (2026-11-29). This includes real
  Node Ed25519 signatures verified by noble, signed ticket tampering and clock
  checks, cache ordering and mocked SDK denial precedence. Full application
  TypeScript checking also passed after these changes.

Reference APIs: [Expo local modules](https://docs.expo.dev/modules/get-started/),
[Expo notifications](https://docs.expo.dev/versions/latest/sdk/notifications/),
[Supabase React Native auth](https://supabase.com/docs/guides/auth/quickstarts/react-native),
[RevenueCat React Native](https://github.com/RevenueCat/react-native-purchases),
[noble ciphers](https://github.com/paulmillr/noble-ciphers),
[noble hashes](https://github.com/paulmillr/noble-hashes).

## Adaptive companion voice and widgets

The revamp adds Android `SpeechRecognizer` through the existing local Expo module. It needs `RECORD_AUDIO` permission, a speech-recognition service and an updated native development build. The OS provider may send audio to its own servers. Daywrite does not create raw recording files. Captured text is editable before the normal proposal/review/confirmation flow. Permission failure, interruption, unavailable service, timeout and cancellation keep the existing text draft usable. Web uses text/keyboard dictation and an explicit in-app-voice unavailable message.

Rebuild the native client after pulling this revamp. On a correctly configured Android development machine, regenerate/review native configuration with `npx expo prebuild --platform android --no-install`, then use `npm run dev:android`. Inspect the merged app manifest to ensure an old generated `tools:node="remove"` entry is not still blocking RECORD_AUDIO. Do not delete customized native sources to resolve that. A fresh checkout generates the new configuration directly. Normal daily work remains `npm run dev` after installing the updated client.

Widget snapshots include roadmap outcomes and optional suggested guidance with home deep links. They do not count unaccepted suggestions as completed sessions. Companion reminders share notification/quiet-hour controls and respect paused roadmaps and shared capacity. Verify microphone behavior, recognizer callbacks, process/background cleanup, widget rendering and permissions on real hardware. This workspace has Java but no configured Android SDK; no native build/device verification is claimed for the revamp.

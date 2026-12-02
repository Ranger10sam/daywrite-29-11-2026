# QA evidence and remaining checks

Evidence labels: **local** means actually executed in this workspace; **mocked** means a platform/provider boundary was replaced; **device/external** requires the actual named environment. A mock test does not verify the corresponding real integration.

## Journal interaction and welcome flow — 2026-12-02

- TypeScript and ESLint passed; 265 tests in 31 Vitest files passed. New tests enforce headline length, distinct template starters/guidance, and today-only tag editing that preserves original words, mood and completion metadata.
- DateStrip now has explicit 100px height/maxHeight and no flex growth. Calendar toggles request a native layout animation unless reduced motion is enabled; this does not add tab transition or pressed-state animation.
- JournalModal is the single app modal base, including the compact notification prompt, and owns common header/back/close, keyboard avoidance and a shared toast viewport. In-flight editor operations guard hardware back. Errors use FeedbackToast or the shared ErrorText adapter; notification-test failures use toast directly.
- Auth landing now routes unauthenticated users to Google sign-in, then through existing per-owner onboarding/home selection. The existing development authentication bypass is retained; remote Google identity and account isolation code are unchanged.
- Browser regression source was adjusted for review-only tags, random headings, shared close controls, and disabled today's Insights cards. These scenarios were not executed for this update.
- Physical Android keyboard/resize behavior, calendar layout transitions, font scaling, toast visibility above native modals, Google return/onboarding transitions and the new template carousel require device/visual verification. No Android build or production deployment was performed. No environment or signing files changed.

## Mood overview, timelines and tags — 2026-12-02

- TypeScript, ESLint and the interpret-journal Deno check passed; 262 Vitest tests in 30 files passed. New tests cover canonical/deduplicated tags, schema compatibility, empty graph days, daily mood-mode ties, and month/year boundaries. AI request assertions now include tags and the existing-tag vocabulary.
- Browser control was intermittent, but actual local UI checks confirmed the distinct moment starter, one-sentence disclosure, live tag creation, private review with the selected tag and original text, saving a tagged joyful entry, updated Insights percentages/counts, and tag filtering from two mood pages to one. No live OpenAI call was made.
- The browser exposed react-native-svg responder warnings on interactive circles. Graph points now use web click events on web and touch events on native; accessible date chips are an alternative selector. The final event-handler correction passed static checks but was not browser-retested.
- Graphs use the most-logged mood per day, with the latest check-in breaking ties. Missing days are not connected. Mood proportions use only entries with a mood; tag counts are page frequencies without causal claims. Date ranges follow the journal timezone. No animation loops were introduced.
- Tags are owner-local metadata, capped at 12 per entry and 32 characters each. New names join the vocabulary only on save. AI receives selected tags plus up to 80 tag names from earlier AI-assisted pages; privately saved pages are excluded from that historical vocabulary. Existing drafts without tags stay compatible.
- Deploy the revised endpoint for AI tag proposals: `npx supabase functions deploy interpret-journal --import-map supabase/functions/deno.json`. Deployment has not been performed here; manual tags and metrics work without it.
- Remaining: physical Android layout/touch/keyboard testing, complete visual QA at phone widths and 30-day graph interaction. No native build, environment or signing changes; existing dependencies supply SVG and gradients.

## Private entry mapping and sign-in discovery — 2026-12-02

- TypeScript, ESLint and the affected Edge Function Deno check passed. Full Vitest execution passed 257 tests and exposed one obsolete SQLite title expectation; after updating that expectation and checking persisted events, all 15 tests in the two affected journal suites passed (258 tests now covered in total).
- Added a regression case for all 8,000 input characters landing in What happened with the selected mood also filling emotions; unchanged old entries are not migrated or rewritten. Browser regression assertions were updated for private review fields and settings breadcrumbs but not executed.
- Sign-in banners react to session restoration and auth changes, use static press feedback, and lead to the existing Google-only sign-in flow. The copy does not promise journal cloud sync or unlimited AI usage; those capabilities were not added.
- Actual browser rendering, native visual checks and Google sign-in remain unverified for this change. No Android build, deployment, environment or signing-file changes.

## Notification access and delivery diagnostics — 2026-12-01

- TypeScript and ESLint passed; all 257 tests in 29 files passed. Four new tests mock native permission/channel status, permanent denial/settings routing, non-repeating 5/15-second delivery requests, foreground handler registration and diagnostic-only cancellation.
- The prompt runs on launch and background-to-active visits, stays dismissible for that visit, and avoids immediately prompting again on return from its own system settings flow. Web does not show a device-permission prompt.
- Manual device checks remain: cold launch denied, channel-only denial, Not now, enable, return from system settings, background-return prompt, foreground/background delivery and actual sound/banner settings. No APK/AAB was built or device notification delivered in this workspace.
- To test: open the native app, Settings → Notifications, enable access, then use either 5-second test while foregrounded or 15-second test followed by Home. Check the notification shade. The two examples reflect habit and one-time reminder content; both diagnostic triggers fire only once and do not test remote push. Cancel pending tests leaves genuine activity reminders intact.

## Make space and revisit — 2026-12-01

- **Local:** TypeScript passed; 253 tests in 28 Vitest files passed. New cases cover metadata compatibility, date-based daily completion, persistent one-time completion, privacy/owner context filtering, unsupported AI IDs/evidence, save retry idempotence, pause ownership, and mocked notification scheduling/cancellation/permission denial. The `interpret-journal` Edge Function passed Deno check with the existing functions config.
- **Not executed:** live OpenAI quality, browser interaction for this release, Android notification delivery/reboot behavior, device frame timing, or an Android build. Notification tests replace the OS SDK.
- Deploy the revised AI endpoint before using these features: `npx supabase functions deploy interpret-journal --import-map supabase/functions/deno.json`. This deployment has not been performed here. The client accepts older endpoint responses, but those responses do not include the new proposals.
- First version: daily habits start today; one-time reminders accept a future device-local date/time. Device alerts are optional, native-only, and reconciled on launch, foreground, journal changes and date changes. Daily notifications recur at their chosen time, including days already logged. At most 30 activity notifications are scheduled. Pausing or deleting the originating page cancels its reminder on the next reconciliation.
- AI context contains up to 30 active activities and 12 earlier AI-assisted page titles/summary excerpts. Private entries are excluded from this context (daily recap consent remains a separate existing setting). Completion matching is conservative and reviewable; exact excerpts and valid IDs do not prove semantic correctness.
- Revisit cards cite existing owner-scoped pages and can be hidden for the current view. Deleting a cited page removes its expandable citation; hiding is not yet durable feedback to the model. Activity metadata is device-local, like journal entries; no new cloud sync service was added.
- Removal points: `companionModel.ts` defines optional metadata, `companion.ts` handles context/matching, `CompanionReview.tsx` and `SpacesPanel.tsx` own activity UI, `RevisitCard.tsx` owns connections, and `spaceReminders.ts` owns OS scheduling. Keep entry schema compatibility if disabling the UI. `allowImportingTsExtensions` permits the same schema to typecheck in Expo and Deno.

## Navigation render audit — 2026-12-01

Source audit found multiple contributors, beyond icon animation. React Native's installed `Pressability` calls the action on release but can delay `onPressOut` to meet its default 130 ms minimum press duration. `Pressable` updates React pressed state when its style/children are functions. The tab styles and homepage icon render functions enabled that extra update after navigation had begun. This is a source-level explanation of the reported ordering, not a measured Android frame trace.

| Navigation area | Change |
| --- | --- |
| Four tabs | Static press content/styles with native Android ripple; scenes prepared once at startup rather than on first tap. Startup now does more work. |
| Homepage editor cards and CTA | Stable memoized home content; editor state hosted outside it; no press-triggered icon effect. |
| Logs calendar/date/entry/editor | Static controls; memoized calendar and date calculations; no first-mount calendar fade. |
| Insights day/page/back | Static controls; memoized grouped entries and recap revisions rather than rehashing on each modal action. |
| Settings sections and back | Static controls; selected labels/colors still update immediately. |
| Auth/onboarding/account deletion/licenses/not-found | Audited redirects and shared controls. Removed shared button pressed-state style renders and card entry animations that overlapped native stack transitions. Auth and destructive-action checks retained. |
| Modal/review/voice | One modal entrance fade; content starts visible and animates only on actual step changes. Retained voice pulse is non-interactive; back/close/mic icons are static. |
| Root navigator | Journal runtime moved to a sibling component so journal background updates don't re-render the root stack; memoized palette objects. |

- **Local:** TypeScript and ESLint passed. All 243 existing Vitest tests in 26 files passed during the audit. These tests do not measure navigation latency.
- Extended browser regression coverage to include both homepage editor cards, one-modal-only behavior, closing back to Today, and all nested settings sections/back controls. The scenario has not been executed: local browser control approval timed out on both permitted attempts.
- Metro compiled a web bundle during the attempted browser check. Native SVG accessibility props were subsequently restricted to native platforms after that preview emitted SVG component diagnostics. Final browser rendering remains unverified.
- **Device/external:** Validate rapid taps, cancelled drags, first and repeat tab visits, editor open/close/review, Android back and keyboard dismissal on the affected device with frame timing. No Android build or device performance trace was run. Environment and signing configuration are unchanged.

## Immediate tab navigation follow-up — 2026-12-01

- Removed navbar motion entirely after reported device contention persisted. Tab icons use plain SVG, with no focus-triggered animation, replay counter or motion preference subscription.
- **Local:** TypeScript passed; all 243 Vitest tests in 26 files passed. ESLint passed.
- Extended the existing browser scenario to assert the bar starts no Web Animations during switching. Browser execution and physical Android frame timing have not been verified for this follow-up. No Android build was run.

## Floating tab bar stability — 2026-12-01

- Integrated latest develop commit `3c3b4b5` before editing; preserved its updated icons and screens.
- **Local:** TypeScript, ESLint and configuration checks passed. All 243 Vitest tests in 26 files passed.
- Added browser coverage for centered placement at phone, desktop and landscape sizes, repeated active-tab presses, and rapid switching through all four tabs. This new scenario has not been executed.
- The first browser inspection exposed a custom tab-bar render callback issue, which was corrected with a JSX component boundary. Fresh browser verification was then blocked by automatic approval timeouts on both permitted attempts; final visual behavior remains unverified.
- **Device/external:** Android safe-area positioning and rapid tab switching still need device validation. No Android build was run; environment, signing and service configuration files were unchanged.

## Real-service integration changes — 2026-11-30

- Google-only follow-up, integrated with develop 87fcb28: TypeScript and configuration checks passed; 214 Vitest tests in 21 files passed, including 18 mocked OAuth/auth/browser tests for cancellation, duplicate code exchange, owner switching and deletion identity. These do not prove live Google consent, Android browser return or native compilation; the hosted Google provider is still owner-configured.

- TypeScript and ESLint passed; 201 Vitest tests passed in 20 files on Node 24. Billing tests mock the native store/server boundaries; they do not execute a Play purchase.
- Actual PostgreSQL WASM migrations passed 78 assertions (53 original, 8 companion, 17 direct-billing/provider checks). This does not prove live Supabase behavior or concurrent database locking.
- All 15 Edge Function entrypoints type-checked; the standard Deno test harness passed all 22 backend tests. All three Playwright Chrome scenarios passed against local Metro (1.3 minutes). These cover local app flows, not live provider calls.
- Local credentials are incomplete: Supabase public URL/key and server service secrets are not configured. No actual OpenAI request, Brevo email, Google purchase or cloud deployment has been performed here.
- A new Android build is required. Kotlin/Gradle compilation and physical-device verification remain outstanding; follow docs/end-to-end-testing.md.

## Executed locally

- [x] Repository inspected and cloned before edits; both workspace and remote were empty.
- [x] Strict TypeScript and lint executed; final post-integration rerun required below.
- [x] Vitest pure rules, actual Zustand operations with mocked platform persistence, fake network queue and genuine Node SQLite transaction tests.
- [x] Native service unit tests: authenticated backup roundtrip/wrong-password/tamper handling, production/sandbox entitlement boundaries, event sanitation, quiet hours, DST, and disabled/completed reminders.
- [x] Mocked SDK races: older reminders/snapshots cannot win after newer work or account clearing. SecureStore chunk boundaries preserve Unicode.
- [x] Actual migration executed under isolated PostgreSQL WASM with Supabase role/Auth fixtures. 53 assertions cover private ownership, cross-user writes, immutable history, expected versions, dedupe, four active Free journeys, verified Pro, downgrade selection, quota reservations, stale billing events and isolated development sandbox policy.
- [x] Ten Edge Function entrypoints type-check. Server schemas/planning/billing/ticket unit tests executed under Deno; final count recorded after final run.
- [x] Scoped patched fingerprint glob dependency passes its real build-tool path matching integration test.
- [x] Android Hermes JS export succeeded and native Android prebuild generated successfully. This does not compile Kotlin, link SQLCipher or create a signed AAB.
- [x] Android local module discovered by Expo autolinking; widget resource/manifest XML parsed.
- [x] Final integrated `npm run check`: TypeScript passed, lint passed with zero findings, 147 tests passed in 15 files, configuration checks passed (supported Node 24.22.3; 2026-11-29).
- [x] Final fresh network-enabled `npm audit --audit-level=moderate`: found 0 vulnerabilities after the scoped fingerprint/minimatch patch. No dependencies changed after this audit.
- [x] Final Android prebuild passed; generated properties enable SQLCipher and the manifest disables OS backup. This is configuration generation, not native compilation.
- [x] Final Android JavaScript/Hermes export passed: 2,326 modules, 30 assets, 8.9 MB Hermes bundle. This does not establish Kotlin/Gradle compilation or AAB success.
- [x] Two Playwright browser scenarios passed in 3.8 minutes against fresh Metro with Node 24.22.3 and Chrome. See docs/browser-qa.md and output/playwright/report/index.html.

## User flows

| Flow | Source coverage / local evidence | Required external validation |
| --- | --- | --- |
| New user and resumable onboarding | Browser QA and persistent draft implementation | Interrupted Android activity/process restart |
| First journey and editable plan | Rules/schema/store tests; browser QA | Android keyboard/font scaling |
| Custom schedule and calendar | Recurrence/rest/breaks/timezone tests; browser QA | Travel, device timezone changes, actual midnight |
| Complete mission and partial progress | Store/deduplication tests; browser QA | Native SQLite bridge/restart |
| Miss scheduled session | Date-only missed detection excludes rest | Real reminder and midnight behavior |
| Rescue preview, acceptance and Undo | Store/revision tests; browser QA | Android back-stack and accessibility |
| Private note add/search/edit/delete | Store tests; browser QA | Two-device conflict UX with real Supabase |
| Insights | Numerical unit tests, actual chart source | Device screen reader and font scaling |
| Four active goals and fifth rejection | Store and PostgreSQL assertions | End-to-end real account roundtrip |
| Sandbox upgrade, more journeys, restore, expiration | Billing adapter tests and server SQL lifecycle rules only | Google Play track + server verification + actual device |
| Widgets | Snapshot schema, mocked updates, native source/autolinking | All four launcher renders; force-stop/reboot/day-change/expiry |
| Offline progress and reconnect without duplication | Transaction/outbox/fake-transport tests | Two real offline devices and real Supabase |
| JSON/encrypted export/import | Validation/dedupe/crypto tests | Android document picker, share sheet and password performance |
| Account deletion | Recent-auth authorization and owned cascade source/tests | Real Auth account, AMR token and cascade/cleanup |
| AI remote fallback | Gateway validation and failure tests | Actual provider timeout/quota/response/deployment |

## Explicit release gates

- [ ] `supabase test db` pgTAP suite on the actual supported local Supabase stack.
- [ ] Real email verification/password reset/session refresh, account switching and logout on Android.
- [ ] Native SQLCipher build starts and reports a nonempty cipher version, existing DB opens with its secure key, bad/missing keys fail safely. A JS check cannot verify native encryption.
- [ ] Signed offline entitlement binds current account, survives offline restart, expires on time, rejects tampering/clock rollback, and clears on logout/deletion. Review the bounded offline revocation delay.
- [ ] Real purchases: monthly/yearly, eligible trial, acknowledgement, active/cancelled/grace/billing-failure/refund/revoked/expired states and restore/transfer.
- [ ] Every reminder category and quiet-hours setting checked on a representative Android device; no rest-day reminders or exact-alarm permission.
- [ ] All 22 brief E2E scenarios executed on the intended release build, including Pro and authenticated integrations.
- [ ] TalkBack, touch targets, color contrast, large text, hardware back, unsaved edits and reduced motion reviewed on Android.
- [ ] Actual device startup/memory/frame measurements. No 60 FPS or startup-time claim before measurement.

Final command output, browser evidence and limitations are recorded below when checks finish.

## Final observed local results — 2026-11-29

| Check | Result | Scope |
| --- | --- | --- |
| TypeScript, ESLint, configuration validation | Passed | Full application source, tests and native build configuration |
| Vitest | 147 passed, 15 files | Rules, store operations, actual Node SQLite transactions, mocked native/remote adapters and real cryptographic interoperability |
| Browser E2E | 2 passed, 3.8 minutes | Onboarding, decimal/custom-date keyboard input, plan creation, reload, month/week/calendar agenda, partial/repeat progress, private notes, rescue/undo, offline completion, correct progress/adherence, responsive layout and Free limit |
| Deno backend | 14 passed; all ten entrypoints type-check | Validation, deterministic planning, billing and signed tickets |
| PostgreSQL WASM | 53 assertions passed | Actual migration under minimal Auth/role fixtures, owner isolation, versions/idempotence, quotas, entitlements and explicit development sandbox policy |
| Registry audit | 0 vulnerabilities | Fresh network-enabled audit after the scoped build-tool patch |
| Android prebuild | Passed | Package, icons, splash, SQLCipher build property, no OS backup and local module configuration |
| Android JS/Hermes export | Passed: 2,326 modules, 30 assets, 8.9 MB | Final output is in dist-android; not Kotlin/Gradle or AAB verification |

Browser screenshots include output/playwright/calendar-mobile.png and output/playwright/e2e-insights-desktop.png. A cold development bundle took approximately 185 seconds on this Windows environment; this is development compiler overhead, not a measured Android startup time. Earlier stale-cache and hidden retained-screen selector failures were corrected and are not counted as passing runs.

## Additional locally tested safety boundaries

- Entitlements carry an account ID; the store rejects delayed results for another account or an unauthenticated response. Subscription and Profile callbacks use the same binding as automatic refreshes.
- Authenticated planning and sync requests verify their expected account and pin that session's bearer token. A delayed startup restore cannot replace a newer identity transition.
- Account deletion pins the approved identity and removes only its local records and drafts; it does not clear another account's reminders, widget state or local space after a late response.
- Native SQLCipher transactions use the original keyed connection, with serialized native reads/writes/drafts and explicit transaction/rollback recovery. Tests exercise the actual transaction helper with Node SQLite and its native integration with mocks; actual Android SQLCipher remains unverified.
- Muted text, body text and primary controls were checked against surface/background/secondary colors across all five themes; the relevant pairs meet 4.5:1 contrast. Screen-reader and dynamic-text behavior still require device QA.

## Adaptive revamp verification — 2026-11-30

- Final `npm run check` passed on Node 24.22.3: TypeScript, lint with no findings, **191 tests in 18 files**, and build configuration/client secret-boundary checks.
- Deno checked all **11** Edge Function entrypoints, including `interpret-update`; all **14** backend unit tests passed.
- Actual PostgreSQL WASM executed both migrations: all **53** existing assertions plus **8** companion CAS/owner/privacy/retry assertions passed. This is not a deployed Supabase instance or a concurrent multi-connection test.
- Actual Node SQLite test advances a v1 database to user_version 2 while preserving stored snapshot bytes; initialization upgrades the payload without resetting original records. Disk-full store tests keep multi-record proposals invisible and retryable.
- Added boundary tests cover draft-only interpretation, owner changes, privacy projection, failed network requests, CAS conflicts, corrections, invalid units/amounts, completed-book aggregation, book-length edits, historical habit schedules, capacity, forecast evidence and deletion from undo snapshots.
- Native `SpeechRecognizer`, permissions, Kotlin changes, Android widget rendering and notification behavior still require a rebuilt client and hardware. Java is present; no configured Android SDK was available here. Do not interpret source checks or JS bundling as a native build.
- Authenticated AI/provider and cloud deployment are not performed by this revamp. Configure/deploy the migration and function as documented before testing real services.
- Earlier native export/prebuild/audit evidence describes the original version unless a new result is recorded below.
- Final Chrome browser run passed all **3 scenarios** in 2.2 minutes: preserved legacy flows/Free limit plus the adaptive reading flow, corrections, guarded undo, offline progress, restart, zero captured runtime/console errors in the companion scenario and mobile/desktop overflow checks. Screenshot: output/playwright/companion-reading-mobile.png. One pre-existing navigation timing race in the legacy test was fixed by capturing its URL after the destination became visible.
- Final Android JavaScript/Hermes export passed for the revamp: **2,341 modules, 30 assets, approximately 9 MB Hermes bundle**, exported to dist-android. This verifies JavaScript bundling; it does not compile or exercise the new Kotlin speech-recognition implementation.

## Conversation-first revamp — 2026-12-01

- 219 unit/regression tests passed, including experience creation/correction without fabricated goal or mood progress.
- TypeScript, lint, build-configuration checks and interpreter Deno type-check executed; final outcomes reported in the change summary.
- Browser webview attachment timed out. The updated browser journey is committed but not claimed as executed.
- No APK/AAB, Gradle build or physical speech test performed at the owner’s request. Platform speech timing can vary.

## Modal/navigation corrections — 2026-12-01

- All 219 regression tests passed. TypeScript and lint checks executed for the revised modal, controls and navigation.
- Browser scenario updated for the Create action; browser interaction and native code-7 behavior remain unverified on hardware.
- No Android build performed.

## Journal MVP reset — 2026-12-01

- Full Vitest suite: 228 tests passed in 24 files, including 8 journal/calendar/web-persistence tests and 1 actual SQLite account-isolation/CRUD test.
- TypeScript, ESLint, configuration checks and interpret-journal Deno type-check passed.
- Manual browser flow: onboarding with a name, mood selection, private text entry, editable review, save, calendar Logs navigation, reopening the exact saved text, Settings and switching to light appearance. The initial empty-text warning was corrected and the refreshed screen showed no warning.
- No live AI extraction, cloud deployment, Android voice/device check or APK/AAB build was performed.
- Original env files/templates, package dependencies, signing/version/EAS/native configuration have no changes. Existing backend configuration is retained; only a new function entry is added.

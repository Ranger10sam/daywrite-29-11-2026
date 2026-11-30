# Daywrite implementation tracker

Status vocabulary: Not started, In progress, Blocked, Completed, Verified. Verified requires recorded test evidence. External integrations tested with mocks remain unverified against real services.

| ID | Area / description | Priority | Status | Dependencies | Acceptance criteria | Relevant files | Test evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SET-01 | Inspect and preserve repository | P0 | Verified | None | Existing repository inspected before edits | .git, DECISIONS.md | Local folder and cloned GitHub repository both empty; clone succeeded |
| APP-01 | Expo modular architecture and strict types | P0 | Verified | SET-01 | Install, type check and export Android JavaScript | package.json, app/, src/ | Full typecheck/lint and final Hermes export passed: 2,326 modules, 30 assets, 8.9 MB; native compilation remains AND-02 |
| DS-01 | Accessible pastel design system and motion | P1 | Completed | APP-01 | Tokens, reusable controls, reduced motion | src/theme/, src/components/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| NAV-01 | Four tabs, detail routes and deep links | P0 | Completed | APP-01 | Today/Journeys/Insights/Profile, calendar and detail flows | app/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| AUTH-01 | Supabase authentication and deletion | P0 | Completed | APP-01 | Secure sessions, signup/login/reset/logout/delete | src/services/auth/, supabase/functions/ | Adapters tested; live Auth blocked — Supabase configuration required |
| DB-01 | Offline SQLite and migrations | P0 | Completed | APP-01 | Durable transactional writes and safe restart | src/services/storage/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| SYNC-01 | Durable outbox, deduplication and conflicts | P0 | Completed | DB-01 | Offline writes sync once, stale updates conflict | src/store/, supabase/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| GOAL-01 | Journey creation, metrics and four-goal limit | P0 | Completed | DB-01 | Measurable goals, editable schedule and milestones | src/core/, app/journey/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| CAL-01 | Recurrence and interactive calendar | P0 | Completed | GOAL-01 | Date-safe rules, rest/breaks, month/week agenda | src/core/, app/calendar.tsx | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| AI-01 | Validated mock and secure remote planning | P0 | Completed | GOAL-01 | Seven scheduled missions; malformed plans rejected | src/core/, supabase/functions/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| MIS-01 | Mission progress and history | P0 | Completed | GOAL-01 | Partial/complete/skip/reschedule; no duplicate progress | src/core/, src/store/, app/mission/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| PROG-01 | Deterministic progress and milestones | P0 | Verified | GOAL-01 | Units, capped percentage and weighted milestones | src/core/ | Vitest deterministic, cap, weighted milestone and duplicate-occurrence tests pass |
| RES-01 | Rescue proposals and reversible revisions | P0 | Completed | MIS-01 | Feasibility, explicit accept/revert and preserved work | src/core/, app/rescue/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| NOTE-01 | Private notes and search | P1 | Completed | DB-01 | Add/edit/delete/search with conflict handling | src/store/, app/journey/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| INS-01 | Personal analytics and consent-aware events | P1 | Completed | MIS-01 | Actual progress distinct from adherence | app/(tabs)/insights.tsx, src/services/analytics/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| NOT-01 | Local notifications and quiet hours | P1 | Completed | MIS-01 | Permission, category preferences and rest-day safety | src/services/notifications/ | Unit/mocked checks pass; actual Android delivery blocked — device required |
| WID-01 | Four persistent Android widgets | P0 | Completed | MIS-01 | Snapshot, launcher deep links and process-independent updates | plugins/, modules/, src/services/widgets/ | Snapshot and autolinking checks pass; launcher rendering blocked — Android device required |
| BILL-01 | Play subscriptions through RevenueCat | P0 | Completed | AUTH-01 | Monthly/yearly, restore/manage, server entitlement | src/services/billing/, supabase/functions/ | Adapter, signed-ticket and server policy tests pass; Play purchases blocked — owner configuration required |
| PRO-01 | Entitlement-gated themes and downgrade | P1 | Completed | BILL-01 | No data loss or client/import entitlement grants | src/theme/, src/core/, app/subscription.tsx | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| SHARE-01 | Optional achievement preview and share | P1 | Completed | GOAL-01 | User reviews shared fields, notes excluded | app/share/, src/components/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| SEC-01 | RLS, authenticated APIs and safe backups | P0 | Completed | DB-01, AUTH-01 | Private data owner isolation; no secrets/entitlements in backups | supabase/, src/core/, .env.example | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| TEST-01 | Unit, integration and end-to-end tests | P0 | Completed | Core implementation | Meaningful local tests and device flow scripts | tests/, .maestro/, .github/ | Implemented; see exact local evidence and device/external gates below and in QA_CHECKLIST.md |
| AND-01 | Android native configuration and EAS | P0 | Completed | APP-01, WID-01 | Correct package, dev/preview/production configuration | app.config.ts, eas.json | Prebuild configuration passes; signed native build blocked — SDK/EAS/signing configuration required |
| PLAY-01 | Legal review, deployment and store release | P0 | Blocked | All above, owner accounts | Reviewed public policies, real purchases, signed AAB and device QA | web/, RELEASE_CHECKLIST.md | Blocked — External Configuration Required |

This tracker is updated after implementation and actual checks. An implementation status is not a release-readiness claim.

## External verification tasks

Implementation rows above are Completed when source is implemented; they are not blanket native or deployment verification. The following required tasks remain open.

| ID | Description | Priority | Status | Dependencies | Acceptance criteria | Relevant files | Test evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AUTH-02 | Real Supabase Auth, verification/reset and deletion | P0 | Blocked | AUTH-01, owner Supabase/SMTP | Two real accounts remain isolated; fresh-auth deletion removes local/cloud records and drafts | src/services/auth/, supabase/ | Blocked — External Configuration Required |
| DB-02 | Native SQLCipher and restart/recovery verification | P0 | Blocked | DB-01, Android SDK/device | Cipher version present, key opens database, wrong key/build fails safely, offline records survive restart | src/services/storage/, app.config.ts | Mocked native ordering/failure tests and genuine standard SQLite transactions pass; cipher binary unverified |
| SYNC-02 | Real two-device offline reconnect/conflict verification | P0 | Blocked | SYNC-01, AUTH-02 | No duplicate work or stale overwrite across two real disconnected devices | src/services/storage/sync.ts, supabase/ | Fake transport and isolated PostgreSQL tests pass; deployed integration unverified |
| WID-02 | Four widgets, native reminders and native sharing on device | P0 | Blocked | WID-01, NOT-01, SHARE-01 | Correct launcher layouts, process death/date changes, quiet-hour delivery, reviewed PNG sharing | modules/, src/services/ | Source/XML/autolinking and mocked SDK tests pass; device behavior unverified |
| BILL-02 | Play subscription lifecycle and signed offline ticket on device | P0 | Blocked | BILL-01, configured Play/RevenueCat/Supabase | Monthly/yearly, trial eligibility, restore, grace/refund/expiry/transfer and offline expiry correctly enforced | src/services/billing/, supabase/ | Actual cryptographic interoperability and isolated server policy tests pass; real Play integration unverified |
| SEC-02 | Deployed multiuser Supabase pgTAP suite | P0 | Blocked | SEC-01, Supabase local/deployed stack | Full committed pgTAP suite passes under actual Supabase roles/Auth | supabase/tests/rls.test.sql | 53 PostgreSQL WASM assertions pass with minimal fixtures; actual pgTAP not run |
| QA-02 | Hardware back, accessibility and measured performance | P0 | Blocked | Native build/device | TalkBack, font scaling, navigation, cold start, memory and frame timing measured on representative hardware | QA_CHECKLIST.md | Browser layouts and five-theme text contrast pass; hardware measurements unverified |
| AND-02 | Signed AAB, Play policy and release approval | P0 | Blocked | All native/external gates, owner EAS/Play/signing | Correct existing signing identity/version code, successful AAB and completed release checklist | eas.json, RELEASE_CHECKLIST.md | No native compilation, signed AAB, upload or Play approval claimed |

## Working behavior and known boundaries

- Local mode is functional without credentials; it never impersonates a cloud account or grants mock Pro.
- Plan edits and rescue changes are audited. Full Undo refuses to overwrite newer work; users can explicitly restore session workload as a new revision after making progress.
- AI and billing integration sources are implemented, with real-service activation controlled by configuration. Domain routing at formabit.in/api and legal publication are not deployed.
- SQLite stores an owner's snapshot and durable outbox atomically. Large-history startup/memory/incremental-write performance needs device measurement and further normalization before scale.
- Native SQLCipher is configured with a runtime guard and secure key; Android binary verification is still required. Browser preview uses localStorage. Old plaintext development files are preserved and require explicit export/import.
- Signed offline Pro is account-bound and capped at 48 hours; offline revocation can be delayed until expiry. Missing/malformed tickets fail closed.
- Widgets use a bounded cached mission horizon and OS-controlled updates; direct widget completion is not enabled.
- Multi-zone schedule conflicts compare real instants, but the combined calendar presents date labels rather than converting all journey agendas into one travel timezone. Moved partial sessions attribute aggregate daily minutes to their current date while preserving individual audit dates.
- Lighter Rescue Mode remains in effect until explicitly restored; the review explains this. It does not silently ramp work back up after a fixed number of days.
- All 22 requested end-to-end scenarios require final native/service QA; browser and mocked tests cover their locally available subset. Do not infer those external scenarios passed from local source checks.

## Checkpoint evidence

- Development handoff: `.env.example` defaults to login-free development; real Auth is explicitly enabled through `EXPO_PUBLIC_DEV_AUTH_ENABLED=true`. Release authentication cannot be disabled by that switch. `npm run dev` creates a missing local `.env` and starts the Expo development client server. Native APK installation remains an owner/device setup step.

- Repository inspection completed before code changes; the remote was empty.
- Final local check passes under supported Node 24.22.3: TypeScript, lint, 147 tests in 15 files and configuration validation. Tests distinguish actual SQLite/cryptography from mocked native/network boundaries.
- All ten Edge Functions type-check. Fourteen backend tests and 53 assertions against the unchanged migration in isolated PostgreSQL WASM pass. This is not deployed Supabase or pgTAP verification.
- Final Android Hermes export passed (2,326 modules, 30 assets, 8.9 MB); Android prebuild also passed with SQLCipher enabled and backup disabled. No native Gradle/AAB success is claimed.
- Native service unit and mocked-SDK tests pass. Both browser E2E scenarios passed on fresh Metro/Chrome (3.8 minutes); calendar, offline progress, notes, rescue/undo and Free limits were exercised. Android launcher, real notifications, Play lifecycle and real two-device sync still require external configuration/device verification.
- A moderate transitive build-tool minimatch advisory was patched with a scoped override. Its actual Expo fingerprint integration regression passes; the fresh registry audit reports zero vulnerabilities.
- Signed short-lived offline entitlement tickets and fail-closed native SQLCipher configuration are implemented and their local unit/adapter tests pass. These remain unverified on Android until a native build actually checks them.


## Adaptive revamp — 2026-11-30

| ID | Area / description | Priority | Status | Dependencies | Acceptance criteria | Relevant files | Test evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ADP-01 | Separate roadmap, canonical activity, habit and check-in model | P0 | Verified | Existing develop | Mixed metrics, explicit parent aggregation, one time total, corrections and undo | src/core/companion*.ts | Companion domain tests and full 191-test check passed |
| ADP-02 | Non-destructive v1-to-v2 migration and backups | P0 | Verified | ADP-01 | Preserve original records/owners/outbox; older versions fail safely; portable import/export | src/core/schema.ts, src/core/backup.ts, src/services/storage/, src/store/ | Actual SQLite upgrade test, backup roundtrip and store persistence tests passed |
| ADP-03 | Reviewable natural-language capture and manual fallback | P0 | Verified | ADP-01 | Drafts do not write, confirmation atomic/idempotent, ambiguity blocks updates | src/core/companion-intake.ts, src/components/CompanionDashboard.tsx | Reading browser flow plus schema, service and failed-write tests; live provider remains ADP-07 |
| ADP-04 | Adaptive guidance, habits, breaks and wellbeing controls | P0 | Verified | ADP-01 | Shared capacity, historical commitments, optional check-ins and deletion | src/core/companion.ts, src/components/CompanionDashboard.tsx | Capacity, weekly habits, planned rest, forecast evidence and sensitive deletion tests passed |
| ADP-05 | New primary app flows and preserved legacy routes | P0 | Completed | ADP-01..04 | Onboarding, Today, Roadmap, Habits, Insights and existing data usable | app/, src/components/CompanionDashboard.tsx | Browser reading and legacy scenarios; final browser evidence in QA_CHECKLIST.md |
| ADP-06 | Owner-isolated CAS roadmap sync | P0 | Verified | ADP-01 | No cross-account reads/writes, stale-write conflicts, safe retry and explicit device/cloud choice | supabase/migrations/202611300001_companion_workspace.sql, src/services/companion.ts | 8 new actual PostgreSQL WASM assertions and mocked-client privacy/account tests passed; live deployment remains ADP-07 |
| ADP-07 | Deploy and exercise actual AI/Auth/cloud services | P0 | Blocked | Owner Supabase/provider setup | Real signed-in interpretation and two-device CAS conflict resolution | supabase/functions/interpret-update/, docs/backend.md | All 11 entrypoints type-check and 14 backend tests pass; no deployment/live provider execution claimed |
| ADP-08 | Android voice and updated widgets/reminders on hardware | P0 | Blocked | Android SDK, rebuilt client and device | Permission/recognition/background lifecycle, widget and reminder verification | modules/daywrite-widgets/, src/services/voice*, docs/native.md | Source implemented; Android SDK/device build unavailable in this workspace; do not mark native execution verified |

Development remains login-free by default. Local mock interpretation is deliberately bounded; web speech capture has an explicit unavailable state. Review edits/manual forms are in memory, while conversational text drafts persist. See docs/adaptive-revamp.md for the exact functional boundaries.

# Architecture

Daywrite is an Android-first Expo Router application with a browser preview. The current checkout was created from an empty GitHub repository. Android identity: `com.ranger10sam.daywritemobile`.

## Application boundary

`app/` contains four tabs and shallow detail routes. Reusable controls and journey/schedule editors live in `src/components/`. Semantic palette, spacing, radius and theme values live in `src/theme/`. Nunito is bundled with its SIL OFL notice. Reanimated drives real card entrances and progress changes; both system and in-app reduced-motion preferences disable these effects.

`src/core/` contains validated types and pure business rules: date-only recurrence, measurable progress, seven-session planning, adaptations, rescue proposals and versioned backups. `src/store/` serializes mutations. A mutation builds a validated next state and durable outbox, commits to storage, then publishes to the UI. A failed write preserves the prior visible state. Authenticated accounts and the guest account have distinct local owner spaces.

## Persistence and synchronization

On Android, Expo SQLite stores an owner snapshot and outbox in the same transaction with WAL enabled. `sqliteRepository.ts` supplies a migration-driven repository shared with genuine SQLite tests. The browser preview uses localStorage with separate owner keys, and native session credentials use chunked SecureStore rather than the goal database. Browser auth uses sessionStorage.

This initial storage implementation reads an owner's dataset as a snapshot and is not yet optimized for very large histories. Native storage and unfinished drafts use the same SQLCipher connection. A 256-bit random key lives in SecureStore; the adapter supplies it before any database read/WAL operation and requires a nonempty cipher version. It fails closed without plaintext fallback, closes failed connections and preserves existing bytes. Native encryption still requires an actual Android build verification; mocked ordering tests do not prove the shipped binary links SQLCipher. OS backup is disabled because the device-bound key is excluded from restoration. The browser uses localStorage. Encrypted portable backups use Noble AES-256-GCM with a random nonce/salt and PBKDF2-SHA256 at 600,000 iterations. Import validates format, references and ownership, previews counts and deduplicates IDs; it does not restore entitlements or enable analytics consent.

The sync adapter submits bounded idempotent operations, persists exponential retry state, and pulls an ordered server cursor. Expected versions detect conflicts; the user chooses device or server versions for mutable records. Ledger and plan history remain append-only. Local edits made during a request prevent a stale response from replacing current device data. The server enforces identity and ownership independently of the client. See [backend setup](docs/backend.md) for SQL entities, cursor behavior and deployment.

The queue submits only the oldest dependent operation for a record. Conflict previews show the latest device version and newest observed server version; keeping device data creates a fresh operation ID rather than mutating an ID that might already have reached the server. Never-synced archive/pause intents compact their queued journey snapshots safely so an older active-creation intent cannot block archival under the Free limit. Applied receipts normalize server versions only when no newer local operation remains.

## Progress, recurrence and planning

Progress and schedule adherence are separate. Completed work persists across missed/rest days and plan changes. Mission-linked work is deduplicated by stable occurrence identity; manual progress uses unique ledger IDs. Recurrence operates on validated calendar dates in an IANA timezone. Reminder instants convert those local dates/times with DST handling rather than adding 24-hour durations. Schedule rules are stored independently of occurrences; seven sessions are generated ahead, and selecting a calendar date materializes valid sessions for that date.

Local planning is explicitly rule-based. Configured remote requests go through authenticated Supabase functions, never directly to an AI provider. Both gateway and application schemas validate plans; schedule and metric checks bound model output to the user's goal. Remote failure returns a usable rule-based plan with a visible explanation. Rescue suggestions show before/after plans, require acceptance and preserve revisions for guarded Undo.

## Native boundaries

Local reminders use Expo Notifications, category preferences and quiet hours. The local Expo module in `modules/daywrite-widgets/` provides four AppWidget receivers, persisted private snapshots, periodic/date-change updates, deep links and reviewed achievement PNG rendering. The UI process is not required for the widget's cached updates. Cached data cannot generate new mission plans forever; Android controls refresh timing. Native sharing excludes private fields by schema.

Google Play Billing 9.1.0 handles the native purchase sheet directly; the server verifies and acknowledges Google purchase tokens. The application reads exactly monthly/yearly store offerings and never manufactures prices or trial eligibility. Authenticated Pub/Sub notifications trigger fresh Google subscription verification and update server-owned expiring entitlements. Production access never follows a local purchase flag or imported data. Free downgrade keeps all data and lets users choose up to four active journeys to edit.

Optional offline Pro tickets are signed with Ed25519 by the authenticated server. The client verifies the signature against a bundled public key, current account, audience, version, clock and a maximum 48-hour expiry capped by the subscription. Secure cached context identifies the existing local account when an expired Auth token cannot refresh; it does not authorize cloud access. Logout/account changes clear cached tickets. Production rejects sandbox access; an isolated development backend can explicitly enable real sandbox entitlement testing through service-only runtime settings. Positive offline sandbox tickets remain disabled.

## Privacy and operations

PostHog is optional and opt-in; an allowlist accepts only bounded numeric counts and known enum values. Goal text, notes, prompts, names and credentials are excluded. There is no social network, photo upload, location or device-usage collection. Server keys remain in Supabase secrets. Legal web pages are deployable owner-review drafts, not claims of an existing deployment.

CI separates source checks and unsigned JS bundling from credentialed EAS builds. Unit tests, real local SQLite tests, mocked SDK tests, isolated PostgreSQL smoke checks and actual Android/Play/Supabase tests have distinct evidence levels. See QA_CHECKLIST.md and RELEASE_CHECKLIST.md.

## Adaptive revamp — 2026-11-30

The application now separates roadmap nodes, canonical activities, habit commitments, dated measurements and optional check-ins. See docs/adaptive-revamp.md for the audit, proposal contract, migration rules and evidence boundaries. Today, Journeys and Insights use this model; original plans remain reachable through explicit existing-plan links.

Snapshots and backups now use envelope version 2. Both v1 and v2 are readable; initialization upgrades without resetting old collections or the outbox. SQLite user_version 2 prevents an older binary from stripping new fields. A failed load or transaction preserves stored progress. Guest/account namespaces and the SQLCipher key remain unchanged.

Natural-language interpretation produces a typed proposal bound to owner and local revision. Confirmation goes through the serialized atomic store. Corrections supersede canonical activities; guarded undo preserves operation IDs. Whole-workspace cloud CAS is separate from legacy record sync and requires the companion SQL migration. It excludes local check-ins, private transcript notes and undo snapshots. Cross-device replacement is explicit and reviewable.

# Decisions

- 2026-11-29: The task workspace contained no files and the supplied GitHub remote cloned as an empty repository. There is no earlier application to migrate. Preserve the configured remote and Android identity; do not push without request.
- Use current stable Expo packages resolved against Expo's compatibility map. Prefer SDK 58 per brief; record the actual installed versions in package-lock.json.
- Use an explicit local mode without credentials. Local use does not impersonate Supabase authentication or grant paid access.
- Date-only recurrence belongs to the journey's chosen IANA timezone. Timestamped audit records use UTC. Do not derive date-only recurrence by adding 24-hour millisecond intervals.
- The progress ledger is authoritative for recorded work; schedule adherence is a separate metric.
- Production entitlements come from the authenticated server. Imported files, UI flags and development purchase callbacks cannot grant production Pro.
- Public policy pages are owner-review drafts until the owner verifies actual practices and deploys them.
- The npm registry audit identified GHSA-g3hv-75wg-m249 in Expo's fingerprint tool's minimatch 10 dependency. Pin that tool's minimatch to patched 11.0.9 through a scoped override; verify the actual fingerprint path-matching integration and rerun native configuration/bundling. Do not downgrade the application SDK as the audit's automated major-version suggestion proposed.

## Adaptive revamp decisions — 2026-11-30

- Preserve the old journey/session model for existing data rather than inventing a lossy mapping to books, observations and deliverables. New goals use an explicit companion workspace.
- Use a version 2 envelope/database marker, keeping the same encrypted database and owner namespaces. Accept v1 backups but export v2 so older clients fail safely.
- An activity owns time once; named contributions attach outcome-specific values. A book's starting position is baseline, not newly performed work. Explicit completed-book aggregation can traverse checkpoints and respects the annual window.
- AI proposes; deterministic validation and transactional confirmation apply. Timers are optional. Future intentions, ambiguous quantities and mismatched units cannot silently become progress.
- Plan within a shared daily budget, reserve existing commitments, retain historical habit schedules and offer changes instead of catch-up debt. Check-in availability only influences guidance when enabled.
- Check-ins remain local/backups, with separate opt-in for AI context. Raw audio is not persisted by DayWrite. OS speech recognition may process audio remotely, which is disclosed before permission.
- Use manual whole-workspace CAS for new roadmap sync, not an unsafe last-write-wins merge into the legacy sync protocol. Conflict review offers explicit device/cloud replacement with backup guidance. Lost-response retries are idempotent.
- Web speech capture reports unavailable and keeps typing/keyboard dictation usable. Android voice needs a rebuilt native client and device QA; source checks are not that evidence.

## 2026-11-30: real-service testing

The owner's request replaces the original intermediary billing integration with direct Google Play Billing 9.1.0. Only authenticated Google verification can grant Pro; purchase callbacks, diagnostic flags and local modes cannot. Google license purchases require an explicitly isolated development backend policy. The retired webhook returns 410 and historical billing rows remain for migration safety.

OpenAI and Brevo credentials remain server-only. Brevo receives signed Supabase Send Email Hook events. Local development retains guest/mock defaults; real-service mode opts into Auth/email/AI and requires a rebuilt Android client for native billing. Configuration diagnostics report presence only and do not claim external services work.

## 2026-11-30: Google-only authentication

The owner subsequently chose Google as the sole sign-in provider. Use Supabase-hosted OAuth with PKCE, a Google Web client and the system browser on Android; native Google/Firebase SDK credentials and signing fingerprints are not required by this flow. Remove password/signup/reset UI and client methods. Disable Email in the hosted Auth dashboard while allowing new Google accounts. Brevo remains optional backend source, unused by current sign-in. Recent-auth account deletion remains a separate confirmed action after Google verification.

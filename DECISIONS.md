# Decisions

- 2026-11-29: The task workspace contained no files and the supplied GitHub remote cloned as an empty repository. There is no earlier application to migrate. Preserve the configured remote and Android identity; do not push without request.
- Use current stable Expo packages resolved against Expo's compatibility map. Prefer SDK 58 per brief; record the actual installed versions in package-lock.json.
- Use an explicit local mode without credentials. Local use does not impersonate Supabase authentication or grant paid access.
- Date-only recurrence belongs to the journey's chosen IANA timezone. Timestamped audit records use UTC. Do not derive date-only recurrence by adding 24-hour millisecond intervals.
- The progress ledger is authoritative for recorded work; schedule adherence is a separate metric.
- Production entitlements come from the authenticated server. Imported files, UI flags and development purchase callbacks cannot grant production Pro.
- Public policy pages are owner-review drafts until the owner verifies actual practices and deploys them.
- The npm registry audit identified GHSA-g3hv-75wg-m249 in Expo's fingerprint tool's minimatch 10 dependency. Pin that tool's minimatch to patched 11.0.9 through a scoped override; verify the actual fingerprint path-matching integration and rerun native configuration/bundling. Do not downgrade the application SDK as the audit's automated major-version suggestion proposed.

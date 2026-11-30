# Adaptive companion implementation

## Audit and decisions

The v1 Journey combines a result, a recurrence and a scalar target. Missions require a journey and progress entries cannot share a real-world activity across goals. Keep those records and their integrations intact; introduce a versioned companion workspace inside the existing owner snapshot, not a destructive rewrite. Old journeys remain accessible as existing plans. New roadmaps use distinct nodes, activities and check-ins.

## Domain and invariants

Nodes represent journeys, goals, checkpoints and actions. Explicit metric models are cumulative, position (books), observation, deliverable and completed children. Habits link to nodes without duplicating activities. Activity contributions have explicit units and delta/absolute/reread/observation/complete semantics. One activity owns its duration. All outcome aggregation is deterministic. Completed books require explicit confirmation. Baseline positions never become newly logged effort. Parent relationships and dependencies must exist and be acyclic.

AI produces schema-validated drafts; confirmation applies the whole proposal through the serialized transactional store. Owner and workspace revision bind a proposal to its context. Duplicate proposal IDs are no-ops; stale proposals must be reviewed again. Corrections supersede activities; original history survives. Undo is guarded against intervening changes. Sensitive check-ins stay off remote AI unless explicitly permitted.

## Migration and flows

The v1 envelope remains readable and is upgraded to a v2 envelope on successful initialization. An additive companion version 2 workspace defaults to empty when absent; original collections, owner, outbox and cursor are retained semantically. SQLite user_version advances to 2 without changing existing snapshot bytes during SQL migration. Older apps reject the new database/payload instead of stripping unknown companion fields. Native SQLite and web use the same validated snapshot. Backups export v2 and import v1/v2. Existing journeys are not automatically reinterpreted into incompatible outcome models.

Primary flow: describe ambition → review/edit roadmap → confirm → add book with total/baseline → see proposed reading step → describe activity → review extracted updates → confirm → inspect outcomes and history → correction/guarded undo. Manual forms use the same proposal contract. Check-ins, breaks and preferences are explicit optional updates. Voice transcription ends in the same editable text flow.

## Phases and verification

1. Domain/schema/migration and replayable activity ledger.
2. Draft interpretation, review, confirmation and corrections.
3. Roadmap/manual creation, habits, breaks, check-ins, capacity-aware guidance and analytics.
4. Authenticated interpretation, Android OS speech recognition and versioned cloud workspace sync.
5. Integration, regression tests, browser smoke, documentation and develop push.

Native device tests and live provider/Supabase deployment require the owner's configured services; source tests must not be described as those checks.

## Concrete rules and current boundaries

- Book percentages use current position / total pages; baseline is excluded from newly recorded effort. Completed book aggregation is explicit and can traverse intermediate checkpoints. Annual start/end windows apply to book completion dates. Changing a book length does not rewrite historical positions or completion measurements.
- A daily capacity budget spans all new roadmap suggestions and reserves time for existing session plans. Suggested pace can derive from remaining work, available days and the parent book-count roadmap. Recent pace uses a median after three timed activity observations, only when personalization is enabled. No timer is required.
- Weekly habit targets are capped by the number of available scheduled days after breaks. Fully exempt periods preserve but do not increment streaks. Habit edits retain schedule history; weekly edits take effect next Monday.
- Text capture is durable and owner-scoped. Submitted transcripts are cleared after confirmation by default. Review edits remain in memory until confirmation; after a reload, regenerate a proposal from the preserved text. Manual form edits are not yet durable drafts.
- Local mock mode is a bounded rules interpreter, not an offline language model. It handles yearly reading setup, delta/absolute/reread reading logs, basic effort/observations, explicit check-ins, date-qualified breaks and corrections. Ambiguous or unsupported input remains editable and offers manual entry. Remote interpretation supports general schema-validated multi-operation proposals.
- Check-ins remain local and are included in user-exported backups. Cloud workspace sync excludes check-ins, private activity notes and undo snapshots. Enabling AI check-in context sharing is separate from syncing. Deleting check-ins scrubs snapshots and labels in undo history; exported copies must be managed separately.
- Cloud companion sync is explicit in Preferences. It uses a whole-workspace compare-and-swap RPC with lost-receipt retry handling. It provides device/cloud counts and explicit replacement choices, not a silent merge. Export a backup before discarding either side. Legacy record sync continues independently.
- Forecasts apply only to suitable accumulating/position measurements after at least three logged dates spanning a minimum seven-day calendar window. They do not predict changing fitness observations, mood, or deliverable completion from time spent.
- Android voice uses the OS provider, with microphone permission, reviewable transcript, cancellation, timeout and recognizer cleanup. The OS provider may process audio remotely; Daywrite writes no raw audio file. Web offers typing/keyboard dictation and an honest unavailable state. A rebuilt native client is required.
- Widgets show roadmap outcomes and suggested guidance without treating suggestions as completed sessions. One optional companion reminder respects notification preferences, quiet hours and pause eligibility. Android decides refresh timing.

References: [Android SpeechRecognizer](https://developer.android.com/reference/android/speech/SpeechRecognizer), [Expo module API](https://docs.expo.dev/modules/module-api/).

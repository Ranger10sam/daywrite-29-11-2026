# Conversation-first companion

Today starts with a typed or spoken thought. Explicitly submitting a message authorizes AI processing of that message, including feelings the user chooses to share. Prior check-ins remain excluded unless separately opted in. Mood suggestions are reviewable, never diagnoses. Suggestions follow small beginnings, routine cues, repeatable habits and acknowledgement, inspired by the habit-building principles requested by the owner; no book passages are reproduced.

Conversations preserve earlier turns in account-scoped local drafts. Questions keep the user in the conversation; only a question-free review draft can be confirmed. Discarding a draft does not apply any work. Saved updates clear the conversation. Manual tools remain available behind a secondary entry. Existing records and legacy routes are retained to avoid data loss.

Journeys filter roots, supporting goals and habits. Habit cues and rewards are optional additive fields. Standalone habits appear in the daily recommendations. Experiences have an explicit title/place and can be recorded without claiming goal progress. Locations are user supplied, never collected from GPS. Experiences are included in roadmap sync and backups; private check-ins retain the existing local-only sync boundary.

Insights use actual non-superseded activity records for the interactive 7/30-day chart. Missing days are not failures. Mood stays categorical. AI review proposes adjustments against the roadmap; no change is applied automatically.

Android recognition emits partial transcripts and actual sound levels. Silence schedules stopListening after three seconds; platform recognizers may finalize earlier or ignore suggested recognition timing. Permission is requested only if not already granted. No raw audio is stored. A native rebuild is necessary later to test the new events; none was requested or executed for this change.

Settings now separate account, rhythm, appearance, privacy and companion preferences. Generated Gradle outputs and Supabase CLI temporary state are removed from Git tracking, while native sources and local files remain intact.

Validation: source checks and domain regression tests are recorded in QA_CHECKLIST.md. The browser webview failed to attach in this environment, so the revised browser scenario and physical voice/animation behavior require execution on the developer machine. No APK/AAB or Gradle build was run. Deploy interpret-update with the shared import map to enable the revised conversation guidance.

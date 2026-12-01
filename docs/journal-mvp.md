# Daywrite journal MVP

The current product has three tabs: Today, Logs and Settings. Home offers a named, timezone-aware greeting, original reflective quote, five optional mood choices and entry points for events/learnings. The ivory/lavender/peach design and expressive vector faces take direction from the owner-provided Hush references without copying their branding or imagery. Content stays left aligned; paired actions share a row and single primary actions stretch.

Writing and voice both produce an editable original entry. Keep it private constructs a manual review without any AI call or invented events. Reflect with AI sends only the current text/date to interpret-journal. The authenticated, quota-controlled function extracts a reviewable title, summary, tentative mood/emotions, events and learnings. Uncertain mood is null. Nothing is logged before Save to journal; original text is retained alongside the edited extraction.

Logs use a Monday-first monthly calendar and explicit calendar dates. Entries survive restarts, have stable save IDs, and are partitioned by account. Native entries use the existing SQLCipher-backed SQLite connection with a new journal_entries table; web preview uses account-scoped localStorage and is not encrypted storage. There is no journal cloud sync or backup in this MVP; this is stated in Settings. Existing v1/v2 data remains untouched in compatibility storage. Old goal/habit/journey/billing/insight routes and their main UI components have been removed; existing native modules and account/storage compatibility remain so build configuration and existing records are not broken.

The root no longer starts the legacy billing/sync/reminder/widget orchestration. On startup the journal runtime clears old scheduled reminders and widget snapshots. There are no journaling analytics events. Environment files/templates, package dependencies, Android package/signing/version configuration and existing provider credentials are unchanged. The only backend configuration addition is a JWT-gateway entry for the new function, which verifies the exact user token with Supabase Auth itself.

Deploy the new endpoint to the intended project:

    npx supabase functions deploy interpret-journal --import-map supabase/functions/deno.json

No new secret is needed. Existing AI_PROVIDER, OPENAI_API_KEY and AI_MODEL settings apply. AI calls require real sign-in and remote mode; private journaling is available without AI. No cloud resources or historical user data were deleted.

Validation includes calendar/model tests, account-isolated web persistence and actual SQLite CRUD. The browser manual flow exercised onboarding, mood selection, private review/save, date-based logs, reopening a saved entry and appearance settings. This is not evidence of live AI extraction or physical Android voice execution. No APK/AAB was built. The former goal browser scenarios were replaced with a journal scenario because those routes no longer exist.

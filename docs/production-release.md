# Daywrite production release

Copy `.env.example` to `.env` on the release machine and fill the public Supabase key. Fill `.env.server` with the server values and keep it out of Git. Run `npm run check:production-env` with the native Firebase file in place. The check prints missing or invalid key names and does not contact providers.

- In Brevo, verify the sender under **Senders, Domains & Dedicated IPs** and enter its exact address as `BREVO_SENDER_EMAIL`. Generate an API key under **SMTP & API → API Keys** and save it as `BREVO_API_KEY`. [Brevo API key setup](https://developers.brevo.com/reference/quickstart-reference)
- In Firebase **Project settings → General**, copy the **Project ID** to `FCM_PROJECT_ID` and download `google-services.json` for `com.ranger10sam.daywritemobile`. Its `project_info.project_id` must match. Enable the FCM HTTP v1 API and use a separate service account with permission to send to this Firebase project. Base64-encode the private service-account JSON into `FCM_SERVICE_ACCOUNT_BASE64`. [Firebase HTTP v1 setup](https://firebase.google.com/docs/cloud-messaging/send/v1-api)
- If `JOURNAL_CRON_SECRET` is missing, generate it locally with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Save the same value in server secrets and Vault. Reuse the existing value when a job is already configured. [Supabase scheduled functions](https://supabase.com/docs/guides/functions/schedule-functions)
- In `.env`, set `EXPO_PUBLIC_AI_MODE=remote` and `EXPO_PUBLIC_SHOW_TEST_TOOLS=false`. In `.env.server`, set `AI_PROVIDER=remote`, `AI_API_BASE_URL=https://api.openai.com/v1`, `JOURNAL_TEST_TOOLS=false` and `ALLOWED_ORIGINS=https://formabit.in`. Use exact HTTPS browser origins, with no path or trailing slash.

The app uses the Supabase project origin in `EXPO_PUBLIC_SUPABASE_URL` for Auth, journal backup and Edge Functions. The mobile app does not call `formabit.in/api`. Authentication callbacks and Pub/Sub URLs are configured independently. If you add a branded Supabase custom domain, register its `/auth/v1/callback` with Google before changing the app's Supabase origin. [Supabase Google sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

1. Confirm the CLI is linked to the production project. Review `npx supabase db push --remote --dry-run`, then apply pending migrations with `npx supabase db push --remote`. Confirm `npx supabase migration list --remote` shows matching local and remote versions before uploading the app. The CLI targets the local stack without `--remote`. Upload the completed server file with `npx supabase secrets set --env-file .env.server`.
2. Deploy `interpret-journal`, `summarize-journal`, `journal-delivery`, `register-play-account`, `refresh-entitlement`, `google-play-rtdn` and `delete-account` using the shared import map. For example, run `npx supabase functions deploy journal-delivery --import-map supabase/functions/deno.json`. The checked-in gateway configuration delegates token verification to each of these handlers.
3. In production Auth, enable Google, disable the Email provider and leave the Auth Send Email Hook disabled. Allow `daywrite://auth/callback`. Brevo is used by the journal recap worker. In Google Auth Platform, set Daywrite's name and logo for OAuth.
4. Place the cron secret from `.env.server` in Supabase Vault under `journal_cron_secret` and configure the job in [journal-integrations.md](./journal-integrations.md). Confirm the Brevo sender, the matching Firebase project, Play product/base plan IDs and the authenticated Pub/Sub audience.
5. Publish **Daywrite-specific** privacy, terms and account deletion pages before submitting the Play listing. The current FormaBit privacy and terms pages describe its carousel app. The existing Daywrite HTML drafts require review and updating for cloud journal backup, AI recap emails, voice, push and billing. Host the Daywrite pages on separate paths or a dedicated domain, and use their verified URLs in the app configuration and Play listing. Complete Play Data safety using the final Daywrite disclosures.
6. Set the native Gradle upload signing properties and use a `versionCode` higher than the latest Play upload. From the Android directory, run `.\gradlew.bat bundleRelease`. Test the actual release installed from the Play test track before promotion.

Use a test account to complete Google sign-in, write and sync a journal page, and verify it on a second installation. Check widgets, Firebase delivery, an opted-in day-end recap inbox, a Play test purchase and restore, and account deletion. Local checks establish source and configuration validity. Live release checks require the deployed configuration and a Play-installed Android build.

If a fresh installation reports "Could not check your Daywrite account", verify
that the journal migrations are deployed to the same project as the app's
Supabase URL. Startup reads `journal_cloud_profile` and `journal_cloud_pages`;
missing tables produce `PGRST205` and block the account check. Local-only
development bypasses this check, so a working development preview is not a
production schema test. Apply the migrations rather than granting anonymous
access or bypassing the account check.

## AI allowances

Settings → **AI Usage** reads authenticated, per-user usage from the database,
for moment reflections. Weekly reflections are free for signed-in accounts. Daily and email reflections require Pro. Recaps never debit a personal balance. It counts provider requests (including in-flight reservations), not
actual tokens. Failed requests refund the personal allowance. Actual token
diagnostics remain available via `npm run dev:e2e` and the OpenAI usage dashboard.

After applying migrations through `202612040005_unmeter_journal_recaps.sql` and deploying
`summarize-journal`, `journal-delivery` and `interpret-journal`, manage allowances in Supabase's SQL Editor or Table Editor:

```sql
select * from public.journal_ai_plan_limits order by plan, feature;
-- Example: change Free moment allowance without rebuilding or redeploying.
update public.journal_ai_plan_limits
set limit_count = 4, period = 'week'
where plan = 'free' and feature = 'moment';
```

Configure the moment row for each plan. Defaults are three moment requests per week for Free and five per day for Pro. Older recap rows remain for compatibility. The existing journal-delivery cron also prepares opted-in Pro in-app reflections from the previous local day. Email consent is separate.
The shared `AI_DAILY_TOKEN_BUDGET` reservation guard still applies separately.
Email delivery still requires Pro and explicit opt-in.

### Per-account credits and automatic renewal

Migration `202612040003_journal_account_balances.sql` adds
`public.journal_ai_balances`: one persistent row per account and AI feature, with
`used`, `base_limit`, `bonus_credits`, generated `remaining`, and `resets_at`.
Each reservation increments that row's usage and reduces its remaining balance
atomically. `ai_usage` remains the request audit trail, not the mutable balance.
Existing usage is carried over when creating balances or changing plan windows.

To add **10 extra moment credits to just one account**, use the user's Auth UUID
in Supabase's SQL Editor:

```sql
select public.grant_journal_ai_credits(
  'USER_AUTH_UUID'::uuid, 'moment', 10
);
select feature, used, base_limit, bonus_credits, remaining, resets_at
from public.journal_ai_balances
where owner_id = 'USER_AUTH_UUID'::uuid
order by feature;
```

The grant function returns the new remaining balance and initializes/renews the
account first. Grants
cannot unlock disabled features, apply to uncapped features or bypass the shared
provider budget. Do not edit `used` or delete audit rows. Credits are granted by
trusted administrators/service code only, never by the client.

Bonus credits apply **only to the current allowance window** and expire at its
next renewal. The usage page includes them in the displayed total. Existing
plan windows are unchanged: Free moments renew on Monday at
00:00 UTC; Pro moments renew daily at 00:00 UTC.

Migration `202612040004_schedule_journal_balances.sql` uses Supabase `pg_cron` to
run `public.reset_journal_ai_balances()` at midnight UTC daily. It renews only
expired balances, leaving weekly credits intact until Monday. Reads and
reservations also renew expired balances, so missed/delayed cron runs cannot
block credits. New accounts get rows on their first usage read or AI request.
The SQL smoke suite tests the reset function; the scheduler itself requires
Supabase's `pg_cron` extension.

Check the installed schedule and recent execution status in Supabase:

```sql
select jobid, schedule, command, active
from cron.job where jobname = 'daywrite-ai-balance-reset';
select status, return_message, start_time
from cron.job_run_details
where jobid = (select jobid from cron.job where jobname = 'daywrite-ai-balance-reset')
order by start_time desc limit 5;
```

### Temporary delivery tests

On a linked test project, deploy `journal-delivery` and `summarize-journal` and set the server secret `JOURNAL_TEST_TOOLS=true`. Start the app with `npm run dev:e2e`. Under **Settings → Cloud & subscriptions → Integration tests**, choose **Generate a test week**. The preview shows seven synthetic moments from the last completed calendar week in the journal timezone and two habits with dated check-ins. It stays outside the journal database.

Send a weekly review to the signed-in account’s verified email, send a Pro daily recap for the sample Sunday, or send a daily reminder to registered Android devices. Enable cloud notifications on the device first. Each trigger can run once per minute per account. Test emails include the provider’s model and reported token counts for each analysis call. The notification trigger uses FCM directly and does not call AI. When finished, set `JOURNAL_TEST_TOOLS=false` on the test project.

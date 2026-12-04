# Test journal integrations

Apply the journal cloud migration before testing a fresh signed-in install. Review the linked project and pending migrations first.

```powershell
npx supabase db push --dry-run
npx supabase db push
npx supabase functions deploy journal-delivery --import-map supabase/functions/deno.json
```

The signed-in app backs up mood logs, habit definitions and check-ins to Supabase and keeps a device cache. On a device that still has old entries, sign in to the original account and run **Settings → Cloud & subscriptions → Sync journal & habits** before removing anything. Verify the pages and habits on a second install signed into that account. Storage cleared before the first successful backup cannot be restored by this release.

Before distributing the Habits build, apply the journal habits migration and redeploy `interpret-journal` and `summarize-journal` with the shared import map. This adds weekly reflections and makes journal AI consider independently managed habits. The weekly reflection in Insights uses a separate opt-in for automatic generation and does not send email.

Set `EXPO_PUBLIC_SHOW_TEST_TOOLS=true` when starting the client and `JOURNAL_TEST_TOOLS=true` in Edge Function secrets during testing. The temporary controls are in **Settings → Cloud & subscriptions**. Turn both flags off when finished. Local notification tests remain under **Settings → Notifications**.

| Test | Setup and expected result |
| --- | --- |
| Widget | Install a native Android build containing the widget change. Add a Daywrite widget from the launcher, log a page and tap **Refresh Android widget**. The launcher should show today's page count. |
| Google Play | Install from the existing Play test track using a license tester. **Check Play plans and entitlement** reads offers and server entitlement. **Show subscription options** opens the real Play purchase flow when an offer is chosen. **Restore purchases** verifies an existing purchase against the signed-in account. |
| Cloud notification | Build with the matching Firebase Android config. Set server-only `FCM_PROJECT_ID` and `FCM_SERVICE_ACCOUNT_BASE64` for an account allowed to send FCM messages. Tap **Enable on this device** before **Test cloud notification**. Check the system notification shade with Daywrite in the background. For the reconnect check, trigger a push from a second signed-in device while the test Android device is offline, then reconnect it without reopening Daywrite. FCM holds test messages for one hour and recap pushes for one day. Android notification permission and the Gentle reminders channel must be enabled. |
| Recap email | Configure the existing OpenAI and Brevo sender secrets. **Test AI recap email** summarizes a sample page and emails the signed-in, verified address. Check the inbox. |

To run real day-end delivery, generate a separate random `JOURNAL_CRON_SECRET` and set it on the Edge Function. Store the same value under `journal_cron_secret` and the project URL under `project_url` in Supabase Vault. Create a Supabase Cron SQL job after enabling Cron and `pg_net`:

```sql
select cron.schedule('daywrite-journal-recaps', '*/5 * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
      || '/functions/v1/journal-delivery',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' ||
        (select decrypted_secret from vault.decrypted_secrets where name = 'journal_cron_secret')
    ),
    body := '{"action":"run"}'::jsonb,
    timeout_milliseconds := 120000
  );
$job$);
```

Turn on **Email my daily AI reflection** and sync a page. The worker picks up the previous journal day in the account's timezone after midnight and sends the recap to the user's verified email. Registered Android devices also get a generic notification after Brevo accepts the recap. The worker processes up to five accounts per run and retries unconfirmed claims after 20 minutes.

The Google consent name and logo come from Google Auth Platform **Branding**. To use a Daywrite domain in the OAuth URL, configure a Supabase custom domain and register its `/auth/v1/callback` URL in the existing Google OAuth client before pointing `EXPO_PUBLIC_SUPABASE_URL` to it. [Google sign-in setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Supabase custom domains](https://supabase.com/docs/guides/platform/custom-domains)

# End-to-end testing with real services

Use a separate Supabase development project, OpenAI project/key, Brevo sender and Google Play license-test accounts. The app now uses **direct Google Play Billing 9.1.0**, not the removed intermediary SDK. Repository code and mocked tests do not mean these external accounts are already configured.

Setting everything up with new accounts? Follow the step-by-step [environment and Play Store setup guide](env-and-play-store-setup.md). It explains where every `.env` and `.env.server` value comes from, the new upload key, the Play Console setup and the production cut-over. This page focuses on test modes and the test journey.

## 1. Choose the test mode

| Command/build | Auth/email | AI | Billing |
| --- | --- | --- | --- |
| `npm run dev` | `.env` switch; bypassed by default | `.env`; mock by default | Real purchases require sign-in and rebuilt Android client |
| `npm run dev:local` | Bypassed | Explicit local mock | No premium granted |
| `npm run dev:e2e` | Real Supabase | Real authenticated gateway | Direct Play; license testers can use test payments |
| `npm run web:e2e` | Real Supabase; localhost callback | Real authenticated gateway | Unavailable in browser |
| EAS `e2e` | Development APK/client; real account | Metro served with `dev:e2e` | Requires rebuilt client + Play/tester setup |
| EAS `play-test` | Release AAB with preview environment values | Real gateway, bundled JS | Install through Play internal testing; closest to production |

`dev:local` and `dev:e2e` override only their child process configuration; they do not overwrite personal `.env` values. Restart Metro after changing environments. Keep local app data and signed-in account spaces separate. Export/import intentionally when moving guest work into an account. Git only transfers code.

Use Node 24 LTS, Git, `npm ci`, an Android device and either a configured Android SDK/Java 21 installation or EAS cloud builds. Expo Go cannot load this app's encrypted SQLite/native module/billing implementation.

## 2. Configure the two env files

Run:

```powershell
npm run setup:dev
npm run setup:services
```

Both commands refuse to overwrite existing settings. `.env` and `.env.server` stay gitignored. Templates contain placeholders only.

In app `.env`, fill these safe-to-bundle values:

```env
EXPO_PUBLIC_SUPABASE_URL=https://YOUR-DEV-PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR-PUBLISHABLE-KEY
EXPO_PUBLIC_GOOGLE_PLAY_PRODUCT_IDS=daywrite_pro
EXPO_PUBLIC_GOOGLE_PLAY_BASE_PLAN_IDS=monthly,yearly
EXPO_PUBLIC_AUTH_REDIRECT_URL=daywrite://auth/callback
```

For a persistent mode switch also set `EXPO_PUBLIC_DEV_AUTH_ENABLED=true` and `EXPO_PUBLIC_AI_MODE=remote`, then `npm run dev -- --clear`. The named `dev:e2e` command sets those for you without editing the file.

In **server-only** `.env.server`, fill:

```env
AI_PROVIDER=remote
OPENAI_API_KEY=YOUR-PRIVATE-OPENAI-KEY
AI_MODEL=gpt-4.1-mini
AI_API_BASE_URL=https://api.openai.com/v1
AI_DAILY_TOKEN_BUDGET=2000000
BREVO_API_KEY=YOUR-PRIVATE-BREVO-API-KEY
BREVO_SENDER_EMAIL=YOUR-VERIFIED-SENDER
BREVO_SENDER_NAME=Daywrite
SEND_EMAIL_HOOK_SECRET=SECRET-FROM-SUPABASE-HOOK-SETUP
AUTH_EMAIL_REDIRECT_ALLOWLIST=daywrite://auth/callback,http://localhost:8081/auth/callback
GOOGLE_PLAY_PACKAGE_NAME=com.ranger10sam.daywritemobile
GOOGLE_PLAY_PRODUCT_IDS=daywrite_pro
GOOGLE_PLAY_BASE_PLAN_IDS=monthly,yearly
GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64=BASE64-OF-PRIVATE-SERVICE-ACCOUNT-JSON
GOOGLE_PLAY_RTDN_AUDIENCE=YOUR-EXACT-RTDN-PUSH-URL
GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT_EMAIL=YOUR-PUSH-IDENTITY-SERVICE-ACCOUNT
```

Copy other settings from `.env.server.example`. Never prefix private keys with `EXPO_PUBLIC_`, put them into EAS public envs, paste them into chat, or commit filled files. Supabase injects its own server URL/admin credentials; do not copy service-role credentials into the app.

The OpenAI default is the documented GPT-4.1 mini Chat Completions model with JSON output. Your API project must have API billing/model access. A different model must support the configured Chat Completions parameters and JSON mode. Configure usage alerts and an appropriate budget in your OpenAI project too. The server reserves a conservative UTF-8-input/output bound before each paid request; failed calls retain reservations. The developer allowance below changes per-user quotas, never removes the global budget. No actual OpenAI request was made here without your key.

## 3. Provision the Supabase development backend

Create/select the isolated development project. Fill your app URL/publishable key from that project. With Supabase CLI:

```powershell
npx supabase login
npx supabase link --project-ref YOUR_DEV_PROJECT_REF
npx supabase db push
npx supabase secrets set --env-file .env.server
npx supabase functions deploy
```

Review the project reference before applying migrations or secrets. Apply all repository migrations, including companion workspace, direct Google billing and provider-testing quotas. The deployed functions include `interpret-update`, `integration-status`, `register-play-account`, `refresh-entitlement`, `google-play-rtdn` and `send-auth-email`.

The old `revenuecat-webhook` is deliberately a 410 response; remove its old dashboard webhook/credentials and delete the retired deployed function when no longer needed. No old-provider row can grant access through the new policy. Existing old-provider billing records are preserved, but subscriptions must be reverified against Google; there is no automatic cross-provider/account transfer.

In the **development project's owner SQL editor only**:

```sql
update public.runtime_settings
set environment = 'development', allow_sandbox = true,
    dev_ai_daily_limit = 200, dev_ai_feature_limit = 100
where id = 1;
```

That permits real, Google-verified license-test subscriptions to unlock server Pro features in this isolated backend and gives enough AI requests to exercise the app. It does not fabricate purchases or grant Pro from a client flag. Production defaults reject sandbox purchases and keep ordinary Free/Pro quotas. Never enable this setting on the production project. Set `allow_sandbox=false` if testing AI/Auth without billing.

Function gateway legacy `verify_jwt` checks are disabled for modern Supabase signing-key compatibility. Every user endpoint independently requires the Authorization token and calls Auth `getUser(token)` before reading data. Email and Pub/Sub hooks instead verify their signed webhook/OIDC identities. Do not remove those application-level checks.

Enable email/password login and **Confirm email** in Supabase Auth. Add exact redirect URLs:

- `daywrite://auth/callback`
- `http://localhost:8081/auth/callback` for optional browser testing.

The app uses PKCE: open the newest verification/reset link on the same installation/browser that requested it. The callback exchanges its one-use code once even if both the root link handler and callback screen receive it.

### Google sign-in (optional)

The previous Daywrite app (Firebase) offered Google sign-in. This app keeps that option through **Supabase's Google provider**: the app opens Google's consent page in an in-app browser tab, and Supabase returns a one-use PKCE code to `daywrite://auth/callback`. No Android OAuth client, SHA-1 registration, `google-services.json` or Google Sign-In SDK is needed. The old Firebase project and its `google-services.json` (registered for a different package, `com.daywrite`) are not used.

1. In Google Cloud Console, use the project you created for Daywrite. Configure the **OAuth consent screen** (Google Auth Platform):
   - External audience; app name Daywrite; support email `hello@formabit.in`.
   - Privacy and terms URLs on `formabit.in`.
   - The default `openid`/`email`/`profile` scopes.
   - Add `YOUR-PROJECT.supabase.co` to the authorized domains.
   - Publish the app to production. These scopes do not need Google's sensitive-scope verification.
2. Under **Clients**, create a **Web application** OAuth client. Add the authorized redirect URI `https://YOUR-PROJECT.supabase.co/auth/v1/callback` exactly. Detailed steps: [setup guide §6.1](env-and-play-store-setup.md#61-google-sign-in).
3. In Supabase → **Authentication → Sign In / Providers → Google**, enable the provider and paste that client's **Client ID** and **Client Secret**. The client secret is private: never put it in `.env`, EAS public variables or the repository.
4. Keep `daywrite://auth/callback` (and the localhost URL for browser testing) in the redirect allowlist above.
5. Set `EXPO_PUBLIC_GOOGLE_AUTH_ENABLED=true` in `.env` and restart Metro with `--clear`. For EAS builds, set the same variable in each EAS environment that should show the button. While it is `false`, the button stays hidden.
6. Test: **Profile → Sign in or create an account → Continue with Google**, choose an account, and confirm you return signed in. Close the browser tab without choosing (nothing should change), then test **Profile → Account → Delete account permanently** on a Google-only test account: it confirms by asking you to choose the same Google account again.

Supabase links a Google identity to an existing account automatically only when both use the same verified email address. Each account still has its own isolated local space.

## 4. Connect Brevo email

1. In Brevo, authenticate your sending domain using its supplied DNS records and verify a sender address. Enable transactional sending for the account.
2. Create a **Brevo API key** and place it only in `.env.server`/Supabase secrets. An SMTP key is a different credential; this integration does not require SMTP setup.
3. In Supabase Auth → Hooks, configure a **Send Email HTTP hook** pointing at `https://YOUR-DEV-PROJECT.supabase.co/functions/v1/send-auth-email` and generate its signing secret. Leave delivery disabled until the secret is uploaded.
4. Copy the hook signing secret into `SEND_EMAIL_HOOK_SECRET`, upload secrets/redeploy as needed, then enable/save the hook. The hook has platform JWT verification off because it verifies the Standard Webhooks signature itself, including timestamp and body.
5. Keep the email provider enabled. The enabled hook replaces Supabase's built-in sender; do not configure an additional active delivery path expecting a second copy.
6. Test a fresh signup. Check Brevo's transactional log, inbox/spam and the verification link. Then request a password reset and change the password. Expired, reused or wrong-device links must not silently sign in.

The hook sends signup, recovery, magic-link, invitation and email-change messages, plus verification codes/security notifications when requested by Auth. Secure email changes map the two hashes to their documented recipients. Deterministic UUID idempotency keys protect retries from duplicate delivery within Brevo's window. Authentication messages contain sensitive links/codes: never print their payloads or enable verbose body logging.

## 5. Configure Google Play subscriptions and server permissions

1. Use the Play app for package **`com.ranger10sam.daywritemobile`**. Do not create a different package for these products. If you are starting with a new Play developer account, first check which package-name case applies to you ([setup guide §5.2](env-and-play-store-setup.md#52-decide-what-to-do-with-the-package-name)).
2. Create subscription product **`daywrite_pro`** with two auto-renewing base plans: **`monthly`** and **`yearly`**. Activate plans, choose countries and set your intended prices. If you use different IDs, change both app and server env values to match exactly.
3. Optionally create the eligible seven-day free-trial offers in Play. The app displays the actual eligible phases, localized prices and renewal terms returned by Google; it does not manufacture a trial.
4. Enable the **Google Play Android Developer API** in Google Cloud. Create a dedicated service account and grant that identity access to this app in Play Console with the permissions required to read purchases and manage subscriptions/orders (including acknowledgement). A Cloud role alone does not grant Play Console app access.
5. Download its JSON key securely. Base64-encode the complete JSON into `GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64` and upload it as a Supabase server secret. Do not store the JSON in the app/repository or send it to the device. Restrict and rotate it as a private credential.
6. Configure **Real-time developer notifications (RTDN)**: create a Pub/Sub topic, grant Google's `google-play-developer-notifications@system.gserviceaccount.com` identity publishing access, and enter that topic in Play Console's RTDN settings.
7. Create a Pub/Sub **authenticated push subscription** targeting `https://YOUR-DEV-PROJECT.supabase.co/functions/v1/google-play-rtdn`. Choose its service-account identity and set the exact audience. Configure the required Pub/Sub service-agent token-creation permission. Set the corresponding audience and service-account email in the server secrets above.
8. Send the Play/RTDN test notification and check successful delivery. The handler verifies Google's OIDC signature, issuer, audience and service-account email. Event types never directly grant access: it queries Google again.

The app registers a SHA-256 account binding before purchase, sets it in Google's obfuscated account ID, and submits the purchase token for authenticated server verification. Tokens are private server records. One token cannot be claimed by another Daywrite account. Restore uses the original Daywrite account; there is no silent transfer between app accounts. New purchases are acknowledged server-side after verification. Pending payments never unlock Pro. Cancellation retains access only through Google's expiry; hold, pause, expiry and revocation do not grant access. Verified replacement tokens retire older ones.

Add each purchase-testing Google account under **Play Console → License testing**, and separately add it to the internal-testing track when using that track. Accept the track's opt-in invitation with the same Play account. **Internal-test membership alone does not make purchases free.** Confirm that the purchase sheet identifies a test purchase and choose a Google test payment method. Use Play Billing Lab/license-test tools for renewal, failure, grace, cancellation and expiry scenarios.

License testers can also use a sideloaded debug/development build once the app/products/account are configured; the package must match. A Play-installed internal-track AAB is the closest production-equivalent test.

## 6. Build and run

Because the removed SDK and native module changed, an old installed client cannot test this version. Rebuild it.

Local Android machine with SDK/Java/USB debugging:

```powershell
npm ci
npx expo prebuild --platform android --no-install
npm run dev:android
```

Then stop the default Metro process and start the real-services bundle:

```powershell
npm run dev:e2e
```

Alternatively configure your EAS project, then:

```powershell
npm run dev:build:e2e
```

Install that APK and use `npm run dev:e2e` on the same network. Configure EAS's **development** environment with the development Supabase public URL/key and Google product/base-plan IDs.

For the Play internal track:

```powershell
npm run build:android:play-test
```

This uses EAS's **preview** environment for public development-backend values and enables test tools in a release AAB. Upload the AAB to the existing app's internal testing track, preserve its signing identity and choose a version code above the current Play build (see [Play signing and versions](#play-signing-and-versions)). Install through the track invitation. Its JS is bundled and does not need Metro. Never upload the `play-test` build to production: production must use production Supabase values and disable test tools.

After installation, sign in and open **Profile → Integration checks**. Check backend configuration, run the explicit AI smoke request (uses API quota), and query Play offers (no purchase). These diagnostics do not create goals. Configuration-presence checks cannot prove email delivery, Play permissions, RTDN delivery or a successful purchase.

### Play signing and versions

Source version is 2.0.0 / `versionCode: 7`. Every Play upload needs a higher `versionCode` than any build Play has seen for the package. Raise `android.versionCode` for local builds, or the EAS counter for EAS builds.

Every upload of one app must be signed with the **upload key registered in Play Console** (**App integrity → App signing → Upload key certificate**). The recommended path is a **new** upload key: create it with `keytool`, or let EAS generate it, as described in [setup guide §5.4](env-and-play-store-setup.md#54-create-a-new-upload-key).

- **New app (package never uploaded before):** the first bundle you upload registers your new key automatically.
- **Same Play account as the old POC app, with builds already uploaded:** you can request an upload-key reset with the new key's PEM certificate. Alternatively, keep signing with the old key: the old repository's `daywrite.keystore` (PKCS12, alias `daywrite`, SHA-1 `64:BE:FE:80:30:FC:E2:0C:C6:B0:9F:42:E3:AE:BB:7F:2D:5E:23:E3`), copied to the gitignored `credentials\daywrite-upload.keystore`.

**Local release builds** sign with the upload key when these properties are in your user-level `%USERPROFILE%\.gradle\gradle.properties` (never in the repository):

```properties
DAYWRITE_UPLOAD_STORE_FILE=D:/path/to/your-upload.keystore
DAYWRITE_UPLOAD_KEY_ALIAS=your-alias
DAYWRITE_UPLOAD_STORE_PASSWORD=...
DAYWRITE_UPLOAD_KEY_PASSWORD=...
```

`app.config.ts` adds the matching `release` signing config during prebuild. Without the properties, local release builds fall back to Expo's debug key and cannot be uploaded.

- `.\gradlew.bat :app:signingReport` (run in `android` after prebuild) shows the release variant's SHA-1.
- `.\gradlew.bat :app:bundleRelease` writes `android\app\build\outputs\bundle\release\app-release.aab`.
- Local release bundles take public values from `.env.production.local`, then `.env.local`, then `.env.production`, then `.env`.
- `npm run doctor:e2e` reports whether the properties and keystore file are present, without printing them.

**EAS builds** ignore those properties and use EAS credentials. Generate or upload the keystore with `npx eas-cli@27.11.0 credentials -p android` (production profile → Keystore).

Because `eas.json` uses remote versioning, seed the counter once with `npx eas-cli@27.11.0 build:version:set -p android` and enter 7 or higher; `autoIncrement` continues from there.

`npx eas-cli@27.11.0 submit -p android --profile production` uploads to the **internal** track as a **draft** release. It needs a Play service account with release permissions, configured through `eas credentials`. The first upload of a new app must be made manually in Play Console.

Keep at least two offline backups of the keystore and its passwords. Losing them means requesting an upload-key reset from Play.

`npm run doctor:e2e` checks local public config and reports missing names without printing secret values. It does not contact external services or verify deployed credentials. The local developer environment in this workspace still lacks your Supabase URL/key and private service secrets.

## 7. Complete the test journey

1. **Account/email:** fresh signup → actual Brevo email → verify → logout/login → password reset → new-password login. Repeat with an expired/reused link. Confirm account A/B local data isolation.
2. **AI:** use the live connection check, then describe twelve books next year → edit the proposed roadmap → confirm. Add a 320-page book starting at page 84. Log “another eighteen pages” and then “on page 110.” Confirm exact reviewed changes. Describe several activities and check explicit contribution/habit links. An ambiguous book reference must ask before saving.
3. **Progress:** correct a log, undo the latest change, finish a book explicitly, change a book length, and inspect separate annual/book/effort metrics. Reload/restart. Confirm a repeated save does not duplicate work.
4. **Planning/wellbeing:** create a flexible weekly habit, record partial work, add a planned break, pause/resume and change capacity. Opt in/out of check-in use and AI context. Delete check-ins and verify they cannot be restored through undo.
5. **Cloud:** explicitly sync the companion roadmap. On a second device with the same Daywrite account, read it. Edit both copies and exercise the conflict review. Back up before choosing a replacement. Private check-ins/transcript notes remain local by design; legacy records sync separately.
6. **Purchases:** verify the Free limit first → make a Google license-test purchase → confirm server-verified Pro → create the fifth goal → restart → restore on another device with the same Google/Daywrite accounts. A different Daywrite account must not claim the token. Test cancellation, payment pending/decline, grace/hold, expiry, refund/revocation and renewal via Play tools, observing server re-verification/RTDN.
7. **Offline/native:** turn off connectivity and use manual logging, drafts, habits and backups. Reconnect and sync. Test Android speech permission denial/cancel/timeout, notifications/quiet hours and widgets on hardware. Raw audio is not retained by Daywrite.

Optional signed offline Pro tickets require the separate keypair setup in docs/backend.md. They are **production-purchase-only**; license-test subscriptions deliberately do not grant offline paid access. Test ordinary offline app behavior with the sandbox account; production offline Pro needs a controlled genuine production purchase and production signing setup. There is no local premium switch masquerading as an end-to-end purchase test.

Before production, use a separate production backend/keypair, restore `environment='production', allow_sandbox=false`, deploy reviewed policies, verify real Play lifecycle handling, and build the normal production profile. Local tests, mocked SDKs and JS exports do not prove actual email delivery, native compilation, Play purchases or provider availability.

## Sources

- [Google Play billing integration](https://developer.android.com/google/play/billing/integrate)
- [Google license testing and Billing Lab](https://developer.android.com/google/play/billing/test)
- [Google subscriptions v2](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2)
- [Authenticated Pub/Sub push](https://docs.cloud.google.com/pubsub/docs/authenticate-push-subscriptions)
- [Brevo transactional email API](https://developers.brevo.com/docs/send-a-transactional-email)
- [Supabase Send Email Hook](https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook)
- [Supabase signing-key migration](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)
- [OpenAI GPT-4.1 mini](https://developers.openai.com/api/docs/models/gpt-4.1-mini)

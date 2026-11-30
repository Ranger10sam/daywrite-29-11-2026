# Environment and Play Store setup guide

This guide sets up Daywrite from scratch with **new accounts and new keys**. It covers every value in `.env` and `.env.server`, and everything needed to upload the app to Google Play. Follow it in order. Each step names the variables it fills.

Related documents:

- [End-to-end testing](end-to-end-testing.md): what to test once everything is configured.
- [Backend](backend.md): how the server pieces work.
- [Release checklist](../RELEASE_CHECKLIST.md): the gates before a public release.

> **Two kinds of values**
>
> - **`.env`** holds *public* app configuration. Every `EXPO_PUBLIC_*` value is compiled into the app, and anyone who has the APK can read it.
> - **`.env.server`** holds *private* secrets. They are only uploaded to Supabase Edge Function secrets and never reach the phone.
>
> Both files are gitignored. Never commit them, never put a private value in an `EXPO_PUBLIC_*` variable, and never paste secrets into chats or issues. A password manager is the right home for every key below.

Console menu names change over time. If a label differs slightly, look for the closest match.

---

## 0. Plan

### Accounts you will create

| Service | What Daywrite uses it for | Needed for |
| --- | --- | --- |
| [Supabase](https://supabase.com) | Accounts, database, sync, server functions | Everything beyond local guest mode |
| [OpenAI Platform](https://platform.openai.com) | AI goal setup, planning and update interpretation | `EXPO_PUBLIC_AI_MODE=remote` |
| [Brevo](https://www.brevo.com) | Sending sign-up, verification and password-reset emails | Email sign-up |
| [Google Cloud](https://console.cloud.google.com) | Play API service account, purchase notifications (Pub/Sub), optional Google sign-in | Subscriptions |
| [Google Play Console](https://play.google.com/console) | Publishing, testing tracks, subscriptions | Store release |
| [Expo / EAS](https://expo.dev) | Cloud builds, signing credentials, build-time variables | Optional if you only build locally |
| [PostHog](https://posthog.com) | Opt-in product analytics | Optional |
| Static hosting for `formabit.in` | Privacy, terms, account-deletion and support pages | Store listing |

Use one Google account that you control as the owner of both Google Cloud and Play Console.

### Two backends: development and production

Create **two** Supabase projects:

- **`daywrite-dev`** is for testing. Google license-test (sandbox) purchases may unlock Pro here.
- **`daywrite-prod`** is for real users. Sandbox purchases are always rejected.

Your local `.env` and `.env.server` point at **development**. Production values go into a separate, gitignored `.env.server.production` file and the EAS `production` environment ([Part 9](#9-production-cut-over)).

### Order of work

1. [Supabase dev project](#1-supabase-development-project): fills `EXPO_PUBLIC_SUPABASE_*`.
2. [OpenAI](#2-openai): fills `AI_*`, `OPENAI_API_KEY` and `ALLOWED_ORIGINS`.
3. [Brevo and the email hook](#3-brevo-email-and-the-supabase-email-hook): fills `BREVO_*`, `SEND_EMAIL_HOOK_SECRET` and `AUTH_EMAIL_REDIRECT_ALLOWLIST`.
4. [Upload secrets, deploy, first real test](#4-upload-secrets-deploy-and-test-login-and-ai). Login, email and AI work after this step.
5. [Play Console: account, app, upload key, first build, subscriptions, service account, notifications](#5-google-play-console). Fills the `GOOGLE_PLAY_*` values.
6. [Optional extras](#6-optional-extras): Google sign-in, PostHog, offline Pro key.
7. [Store listing and policy declarations](#7-store-listing-and-app-content).
8. [Testing tracks and production access](#8-testing-tracks-and-going-live).
9. [Production cut-over](#9-production-cut-over).

### Replace the reused POC credentials

The workspace still holds a few old proof-of-concept credentials, copied in for convenience. This guide replaces each of them:

| Old item | Where it is now | Replaced in |
| --- | --- | --- |
| FormaBit's OpenAI key | `OPENAI_API_KEY` in `.env.server` | [Step 2](#2-openai). Revoke it at OpenAI only if FormaBit no longer uses it. |
| Old POC upload keystore | `credentials\daywrite-upload.keystore` and the `DAYWRITE_UPLOAD_*` lines in `%USERPROFILE%\.gradle\gradle.properties` | [Step 5.4](#54-create-a-new-upload-key) |
| Old Firebase project `daywrite-c0ef5`, its OAuth client and `google-services.json` | Old repositories only (not used) | [Step 6.1](#61-google-sign-in) creates a new OAuth client |
| PostHog host set to EU | `EXPO_PUBLIC_POSTHOG_HOST` in `.env` | [Step 6.2](#62-posthog-analytics): match your new PostHog region |

---

## Quick reference: every variable

### `.env`: public app configuration

| Variable | Required? | Local development value | Production value (EAS `production`) | Step |
| --- | --- | --- | --- | --- |
| `EXPO_PUBLIC_DEV_AUTH_ENABLED` | Dev only | `false` = local guest mode with no login. `true` = real Supabase login. `npm run dev:e2e` sets `true` for you. | Not needed: release builds always use real accounts. `eas.json` sets it. | [1](#1-supabase-development-project) |
| `EXPO_PUBLIC_SUPABASE_URL` | Yes | Dev project URL | Prod project URL | [1](#1-supabase-development-project) |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Dev publishable key | Prod publishable key | [1](#1-supabase-development-project) |
| `EXPO_PUBLIC_POSTHOG_KEY` | Optional | Blank (analytics off) | `phc_...` if you use analytics | [6.2](#62-posthog-analytics) |
| `EXPO_PUBLIC_POSTHOG_HOST` | With the key | `https://us.i.posthog.com` or `https://eu.i.posthog.com` | Same as your project region | [6.2](#62-posthog-analytics) |
| `EXPO_PUBLIC_GOOGLE_PLAY_PRODUCT_IDS` | Yes | `daywrite_pro` | `daywrite_pro` | [5.8](#58-create-the-subscription) |
| `EXPO_PUBLIC_GOOGLE_PLAY_BASE_PLAN_IDS` | Yes | `monthly,yearly` | `monthly,yearly` | [5.8](#58-create-the-subscription) |
| `EXPO_PUBLIC_AUTH_REDIRECT_URL` | Yes | `daywrite://auth/callback` | `daywrite://auth/callback` | [1](#1-supabase-development-project) |
| `EXPO_PUBLIC_GOOGLE_AUTH_ENABLED` | Optional | `false` until [6.1](#61-google-sign-in) is done | `true` only if Google sign-in is configured on prod | [6.1](#61-google-sign-in) |
| `EXPO_PUBLIC_SHOW_TEST_TOOLS` | Yes | `false`. Development bundles always show the tools anyway. | `false` (set by `eas.json`) | [5.6](#56-eas-project-and-build-environments) |
| `EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY` | Optional | Blank | The production public key, if you enable offline Pro | [6.3](#63-offline-pro-signing-key) |
| `EXPO_PUBLIC_API_BASE_URL` | No | Blank | Blank | Reserved; the app does not read it yet |
| `EXPO_PUBLIC_AI_MODE` | Yes | `mock` (local rules, no AI) or `remote` (server AI). `dev:e2e` sets `remote`. | `remote` (set by `eas.json`) | [2](#2-openai) |

### `.env.server`: private server secrets

| Variable | Required? | Development value | Production value (`.env.server.production`) | Step |
| --- | --- | --- | --- | --- |
| `AI_PROVIDER` | Yes | `remote` | `remote` | [2](#2-openai) |
| `AI_MODEL` | Yes | `gpt-4.1-mini` | `gpt-4.1-mini` | [2](#2-openai) |
| `AI_API_BASE_URL` | Yes | `https://api.openai.com/v1` | Same | [2](#2-openai) |
| `OPENAI_API_KEY` | Yes for AI | Dev key | A separate prod key | [2](#2-openai) |
| `AI_DAILY_TOKEN_BUDGET` | Recommended | e.g. `300000` | Sized to your budget, e.g. `2000000` | [2](#2-openai) |
| `ALLOWED_ORIGINS` | Recommended | `https://formabit.in,http://localhost:8081` | `https://formabit.in` | [2](#2-openai) |
| `BREVO_API_KEY` | Yes for email | `xkeysib-...` | Same key or a separate one | [3](#3-brevo-email-and-the-supabase-email-hook) |
| `BREVO_SENDER_EMAIL` | Yes for email | A verified sender, e.g. `no-reply@formabit.in` | Same | [3](#3-brevo-email-and-the-supabase-email-hook) |
| `BREVO_SENDER_NAME` | Optional | `Daywrite` | `Daywrite` | [3](#3-brevo-email-and-the-supabase-email-hook) |
| `SEND_EMAIL_HOOK_SECRET` | Yes for email | From the **dev** project's hook | From the **prod** project's hook | [3](#3-brevo-email-and-the-supabase-email-hook) |
| `AUTH_EMAIL_REDIRECT_ALLOWLIST` | Yes for email | `daywrite://auth/callback,http://localhost:8081/auth/callback` | `daywrite://auth/callback` | [3](#3-brevo-email-and-the-supabase-email-hook) |
| `GOOGLE_PLAY_PACKAGE_NAME` | Yes for billing | `com.ranger10sam.daywritemobile` | Same | [5.2](#52-decide-what-to-do-with-the-package-name) |
| `GOOGLE_PLAY_PRODUCT_IDS` | Yes for billing | `daywrite_pro` | Same | [5.8](#58-create-the-subscription) |
| `GOOGLE_PLAY_BASE_PLAN_IDS` | Yes for billing | `monthly,yearly` | Same | [5.8](#58-create-the-subscription) |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64` | Yes for billing | Base64 of the service account JSON | Same service account is fine | [5.9](#59-service-account-for-purchase-verification) |
| `GOOGLE_PLAY_RTDN_AUDIENCE` | Yes for billing notifications | The dev push URL | The prod push URL | [5.10](#510-real-time-developer-notifications-rtdn) |
| `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT_EMAIL` | Yes for billing notifications | Push identity email | Same | [5.10](#510-real-time-developer-notifications-rtdn) |
| `OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8` | Optional | Blank | The prod private key, if you enable offline Pro | [6.3](#63-offline-pro-signing-key) |

Do **not** add `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` or any other `SUPABASE_*` name. Supabase injects those into its functions automatically, and the CLI skips secret names starting with `SUPABASE_`.

If either file is missing, recreate it from its template. Neither command overwrites existing files:

```powershell
npm run setup:dev        # creates .env from .env.example
npm run setup:services   # creates .env.server from .env.server.example
```

---

## 1. Supabase development project

Fills `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and checks `EXPO_PUBLIC_AUTH_REDIRECT_URL` and `EXPO_PUBLIC_DEV_AUTH_ENABLED`.

1. Sign in at [supabase.com](https://supabase.com) and click **New project**.
   - Name: `daywrite-dev`.
   - Database password: generate a strong one and save it in your password manager. The CLI asks for it later.
   - Region: the one closest to your users, for example *South Asia (Mumbai)* for India.
   - Wait until the project finishes provisioning.
2. Fill `.env`:
   - `EXPO_PUBLIC_SUPABASE_URL`: **Project Settings → Data API → Project URL**. It looks like `https://abcdefghijklmnopqrst.supabase.co`. The 20-character part is your **project ref**.
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: **Project Settings → API Keys → Publishable key** (starts with `sb_publishable_`). The legacy `anon` key also works. **Never** use the *secret* or `service_role` key here.
3. Create the database tables from the repository migrations. Review the project ref before you confirm:

   ```powershell
   npx supabase login
   npx supabase link --project-ref YOUR_DEV_PROJECT_REF
   npx supabase db push
   ```

4. In **SQL Editor** of the **development project only**, run:

   ```sql
   update public.runtime_settings
   set environment = 'development', allow_sandbox = true,
       dev_ai_daily_limit = 200, dev_ai_feature_limit = 100
   where id = 1;
   ```

   This lets Google license-test purchases unlock Pro and raises AI request limits for testing. A fresh project defaults to `production` with sandbox purchases off. Never run this on the production project.
5. Under **Authentication**:
   - **Sign In / Providers → Email**:
     - Enable the Email provider.
     - Turn on **Confirm email** and **Secure email change**.
   - **URL Configuration**:
     - Set **Site URL** to `https://formabit.in`.
     - Under **Redirect URLs**, add `daywrite://auth/callback`, `daywrite://auth/reset-password` and `http://localhost:8081/auth/callback`.
6. Leave `EXPO_PUBLIC_AUTH_REDIRECT_URL=daywrite://auth/callback`. It must match a redirect URL from the previous step. `npm run web:e2e` swaps in the localhost URL automatically.
7. Set `EXPO_PUBLIC_DEV_AUTH_ENABLED=true` if you want `npm run dev` to use real login. You can also leave it `false` and use `npm run dev:e2e`, which turns it on for that run only.

## 2. OpenAI

Fills `AI_PROVIDER`, `AI_MODEL`, `AI_API_BASE_URL`, `OPENAI_API_KEY`, `AI_DAILY_TOKEN_BUDGET` and `ALLOWED_ORIGINS`, and checks `EXPO_PUBLIC_AI_MODE`.

1. Sign in at [platform.openai.com](https://platform.openai.com). Create a project named `Daywrite`.
2. Under **Billing**, add a payment method or prepaid credits. API billing is separate from a ChatGPT subscription.
3. Under **Limits**, set a monthly budget and an email alert, for example US$10–20 while testing. Make sure the project may use `gpt-4.1-mini`.
4. Under **API keys**, click **Create new secret key**.
   - Choose project `Daywrite` and a name like `daywrite-dev-supabase`.
   - Copy the key immediately (`sk-proj-...`); it is shown only once.
   - Create a second key later for production.
5. Fill `.env.server`:

   | Variable | Value and meaning |
   | --- | --- |
   | `AI_PROVIDER` | `remote`. Any other value disables the real model: plans use the built-in rules, and AI goal setup or interpretation returns "unavailable". |
   | `AI_MODEL` | `gpt-4.1-mini`. If you change it, the model must support Chat Completions with JSON output (`response_format: json_object`) and `temperature`. |
   | `AI_API_BASE_URL` | `https://api.openai.com/v1`, without `/chat/completions`. Any OpenAI-compatible HTTPS endpoint works. |
   | `OPENAI_API_KEY` | The new key from step 4. This replaces the FormaBit key currently in the file. (`AI_API_KEY` is accepted as an alternative name.) |
   | `AI_DAILY_TOKEN_BUDGET` | A global cap on tokens reserved per UTC day, across **all** users. Each request reserves its full input size plus up to 4,096 output tokens, so real usage is lower than the cap. Use a small value such as `300000` while testing. The server default is `120000` if this is unset. |
   | `ALLOWED_ORIGINS` | A comma-separated list of exact browser origins (scheme + host + port, no path or trailing slash) allowed to call the functions. It only matters for the web build (`npm run web:e2e`), because the Android app does not send an `Origin` header. Dev: `https://formabit.in,http://localhost:8081`. Prod: `https://formabit.in`. |

6. In `.env`, set `EXPO_PUBLIC_AI_MODE=remote` to make the app call the server AI. Use `mock` to work offline with the built-in rules; AI buttons are then hidden. `npm run dev:e2e` sets `remote` for that run.

## 3. Brevo email and the Supabase email hook

Fills `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, `AUTH_EMAIL_REDIRECT_ALLOWLIST` and `SEND_EMAIL_HOOK_SECRET`.

Supabase calls the `send-auth-email` function for every authentication email. That function verifies the request's signature and sends the email through Brevo.

1. Create a [Brevo](https://www.brevo.com) account and complete the company profile. Brevo may review a new account before it allows sending.
2. Authenticate your domain:
   - Go to **Senders, Domains & Dedicated IPs → Domains → Add a domain** and enter `formabit.in`.
   - Add the DNS records Brevo shows (Brevo code, DKIM, DMARC) at your DNS provider, then click **Authenticate**.
3. Under **Senders**, add the sender address, for example `no-reply@formabit.in`.
4. Go to **SMTP & API → API keys → Generate a new API key** and copy the key (`xkeysib-...`). It must be an **API key**, not an SMTP key (`xsmtpsib-...`).
5. If Brevo has **Security → Authorised IPs** enabled for your account, deactivate IP blocking for API keys. Supabase functions call Brevo from changing IP addresses, and a blocked call makes sign-up fail with an email error.
6. Fill `.env.server`:
   - `BREVO_API_KEY=xkeysib-...`
   - `BREVO_SENDER_EMAIL=no-reply@formabit.in`. It must exactly match a sender verified in Brevo.
   - `BREVO_SENDER_NAME=Daywrite`. This is the display name in the inbox.
   - `AUTH_EMAIL_REDIRECT_ALLOWLIST=daywrite://auth/callback,http://localhost:8081/auth/callback`
     - Links in emails may only open these addresses. The **first** entry is the fallback when Supabase supplies none.
     - Every entry must also be in Supabase **Redirect URLs** ([step 1.5](#1-supabase-development-project)). Otherwise Supabase falls back to the Site URL and the hook rejects the email as "Unapproved authentication redirect".
     - Production uses only `daywrite://auth/callback`.
7. Deploy the email function so the hook has somewhere to send requests:

   ```powershell
   npx supabase functions deploy send-auth-email
   ```

8. In Supabase, go to **Authentication → Hooks → Add hook → Send Email hook**.
   - Hook type: **HTTPS**.
   - URL: `https://YOUR_DEV_PROJECT_REF.supabase.co/functions/v1/send-auth-email`.
   - Click **Generate secret** and copy the value. It looks like `v1,whsec_...`.
   - Save the hook **disabled** for now.
9. Paste the whole value, including `v1,whsec_`, into `SEND_EMAIL_HOOK_SECRET` in `.env.server`.
10. Upload the secrets ([step 4](#4-upload-secrets-deploy-and-test-login-and-ai)), then return to the hook, **enable** it and save. Once enabled, the hook replaces Supabase's built-in sender, so a missing or wrong secret makes sign-up fail with an email error.

## 4. Upload secrets, deploy and test login and AI

1. In `.env.server`, put `#` in front of any line you have not filled yet, such as the `GOOGLE_PLAY_RTDN_*` lines. Remove the `#` and upload again when you fill them.
2. Upload the secrets and deploy all functions to the linked dev project:

   ```powershell
   npx supabase secrets set --env-file .env.server
   npx supabase functions deploy
   npx supabase secrets list
   ```

   `secrets list` shows names and digests, not values. After changing a value, run `secrets set` again. If a function still seems to use the old value, redeploy that function.
3. Check the local configuration. Neither command prints secret values:

   ```powershell
   npm run check:config
   npm run doctor:e2e
   ```

4. Start the app with real services: `npm run dev:e2e`. Use a development build on the device or emulator.
5. Sign up with a real email address. The Brevo email should arrive; open the link on the same device. Then log in.
6. Open **Profile → Integration checks**. You should see `environment: development`, AI configured and email configured. Run the AI smoke check, which uses one AI request. These checks only confirm that values are present; the real email and a real AI answer are the actual proof.

At this point accounts, email, sync and AI work. Billing needs [step 5](#5-google-play-console).

## 5. Google Play Console

### 5.1 Developer account and payments

1. Sign up at [play.google.com/console/signup](https://play.google.com/console/signup). There is a one-time US$25 fee, identity verification, and an Android-device check through the Play Console app.
   - An **Organization** account needs a D-U-N-S number. It is **not** subject to the closed-testing rule below.
   - A **Personal** account created after 13 Nov 2023 must run a **closed test with at least 12 testers opted in for 14 consecutive days** before it can apply for production access ([Google's rule](https://support.google.com/googleplay/android-developer/answer/14151465)).
2. Set up a **payments profile** (merchant account) with bank and tax details. You need it before you can sell subscriptions.

### 5.2 Decide what to do with the package name

Daywrite's package is `com.ranger10sam.daywritemobile`. Once a bundle with a given package name is uploaded anywhere on Google Play, that name belongs to that app forever. Search **All apps** in your Play Console for it, then follow the case that matches:

| Situation | What to do |
| --- | --- |
| **A.** The package was never uploaded to any Play account | Create the app ([5.3](#53-create-the-app)), make a new upload key ([5.4](#54-create-a-new-upload-key)) and continue. `versionCode` 7 is fine. |
| **B.** The old POC app exists in **the same Play account** you are using | Reuse that app; don't create another. To sign with a new key, request an upload-key reset ([5.4](#54-create-a-new-upload-key)). Every upload needs a `versionCode` above the highest one Play has seen. |
| **C.** The package was uploaded in a **different** (old) Play account | Either transfer the app into the new account (Play Console Help: *Transfer apps to a different developer account*), or rename the package everywhere (below) and treat it as case A. |

To rename the package (case C):

1. Change it in all of these places:
   - `app.config.ts` (`android.package` and `ios.bundleIdentifier`)
   - `GOOGLE_PLAY_PACKAGE_NAME` in `.env.server` and `.env.server.example`
   - `scripts/check-config.mjs`
   - `scripts/doctor-e2e.mjs`
   - the subscription-management URL in `src/services/billing/index.ts`
   - `.maestro/local-journey.yml`
   - the docs
2. Run `npx expo prebuild --platform android --no-install --no-clean`.

### 5.3 Create the app

1. In **Home → Create app**:
   - App name: `Daywrite`.
   - Pick the default language.
   - Choose **App** and **Free**. The download is free and Pro is an in-app subscription; a free app cannot later become paid.
   - Accept the declarations.
2. **Play App Signing** is on by default. Google keeps the *app signing key* that signs what users install. You sign each upload with your own *upload key*. If you lose the upload key, Google can reset it; that is not true of the app signing key.

### 5.4 Create a new upload key

Pick **one** option. Both are fine; option A is simplest if you build with EAS.

**Option A: let EAS generate and store the key.** Requires [5.6](#56-eas-project-and-build-environments) first.

```powershell
npx eas-cli@27.11.0 credentials -p android
```

1. Choose the `production` build profile and **Keystore**, then set up a **new** keystore that EAS generates.
2. In the same menu, download a copy of the keystore. Store it with its passwords in your password manager. You need that copy for local release builds.

**Option B: create it locally with `keytool`.** The `credentials\` folder and `*.keystore` files are gitignored.

```powershell
New-Item -ItemType Directory -Force credentials | Out-Null
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v `
  -storetype PKCS12 -keystore credentials\daywrite-upload-2026.keystore `
  -alias daywrite-upload -keyalg RSA -keysize 2048 -validity 10000
```

`keytool` asks for a password (use the same one for store and key) and your name and organization. Then replace the four old lines in `%USERPROFILE%\.gradle\gradle.properties`. This file is outside the repository; use forward slashes.

```properties
DAYWRITE_UPLOAD_STORE_FILE=D:/Projects/DayWrite/daywrite-one-step-closer/credentials/daywrite-upload-2026.keystore
DAYWRITE_UPLOAD_KEY_ALIAS=daywrite-upload
DAYWRITE_UPLOAD_STORE_PASSWORD=YOUR-PASSWORD
DAYWRITE_UPLOAD_KEY_PASSWORD=YOUR-PASSWORD
```

If you also use EAS, upload this same keystore through `npx eas-cli@27.11.0 credentials -p android` (**Keystore → upload**), so local and cloud builds share one upload key.

**After either option:**

- Print the fingerprints and keep the SHA-1 and SHA-256 with your notes:

  ```powershell
  & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -list -v -keystore credentials\daywrite-upload-2026.keystore -alias daywrite-upload
  ```

- Keep two backups of the keystore and its passwords, for example a password manager plus one offline copy.
- Delete the old `credentials\daywrite-upload.keystore` once nothing points to it.
- `npm run doctor:e2e` reports whether the Gradle properties and keystore file are present, without printing them.

**Upload-key reset (case B only).** Use this if the old POC key was already registered for the app:

1. Export the new certificate:

   ```powershell
   & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -export -rfc -keystore credentials\daywrite-upload-2026.keystore -alias daywrite-upload -file credentials\upload_certificate.pem
   ```

2. In Play Console, go to **Test and release → App integrity → App signing → Request upload key reset** and upload `upload_certificate.pem`.
3. Wait for Google's confirmation email and the effective date before uploading with the new key.

### 5.5 Version numbers

- `app.config.ts` holds `version: "2.0.0"` (shown to users) and `android.versionCode: 7` (internal; every upload needs a higher number).
- **Local builds** use `android.versionCode`. Raise it and run prebuild again before every upload.
- **EAS builds** use a server-side counter (`appVersionSource: remote`, and `autoIncrement` in production). Set its start once; enter 7, or one above the highest code Play has seen:

  ```powershell
  npx eas-cli@27.11.0 build:version:set -p android
  ```

### 5.6 EAS project and build environments

Skip this if you only build locally.

1. Create the EAS project:

   ```powershell
   npx eas-cli@27.11.0 login
   npx eas-cli@27.11.0 init
   ```

2. `app.config.ts` is a dynamic config, so EAS cannot write the project ID into it. It prints the ID instead. Add the ID to `extra` in `app.config.ts`, then run `npx eas-cli@27.11.0 init` again to confirm the link. The ID is not secret and can be committed.

   ```ts
   extra: {
     // ...existing values
     eas: { projectId: "YOUR-EAS-PROJECT-ID" },
   },
   ```

3. EAS cloud builds **do not read your local `.env`**, because it is gitignored and never uploaded. Store the public values in EAS environments instead. `eas.json` maps build profiles to environments:

   | Profile (command) | EAS environment | Backend to use |
   | --- | --- | --- |
   | `development`, `e2e` (`npm run dev:build:android`, `npm run dev:build:e2e`) | `development` | Dev |
   | `play-test` (`npm run build:android:play-test`) | `preview` | Dev |
   | `production` (`npm run build:android`) | `production` | Prod |

4. Push a file of public values to each environment. Never push `.env.server`.

   ```powershell
   npx eas-cli@27.11.0 env:push --environment development --path .env
   npx eas-cli@27.11.0 env:push --environment preview --path .env
   # after Part 9, with the production public values:
   npx eas-cli@27.11.0 env:push --environment production --path .env.production.local
   ```

   Or set one value at a time:

   ```powershell
   npx eas-cli@27.11.0 env:set --environment production --name EXPO_PUBLIC_SUPABASE_URL --value https://YOUR_PROD_PROJECT_REF.supabase.co --visibility plaintext
   ```

   `eas.json` already sets `EXPO_PUBLIC_DEV_AUTH_ENABLED`, `EXPO_PUBLIC_AI_MODE` and `EXPO_PUBLIC_SHOW_TEST_TOOLS` per profile. Test tools are on for `e2e` and `play-test` and off for `production`. You don't need to add those three to EAS.

### 5.7 Build and upload the first bundle (internal testing)

Play only lets you create subscriptions after a bundle that uses Play Billing has been uploaded, so upload a build first. The first upload of a new app must be done by hand in Play Console.

**With EAS** (development backend, test tools on):

```powershell
npm run build:android:play-test
```

**Locally:**

1. A local release bundle reads env files in this order: `.env.production.local`, then `.env.local`, then `.env.production`, then `.env`.
2. Create a gitignored `.env.production.local` with the values to compile into the release:
   - For an internal-test build: your dev values plus `EXPO_PUBLIC_AI_MODE=remote` and `EXPO_PUBLIC_SHOW_TEST_TOOLS=true`.
   - For closed testing or production: the prod values plus `EXPO_PUBLIC_SHOW_TEST_TOOLS=false`.
3. Build:

   ```powershell
   npx expo prebuild --platform android --no-install --no-clean
   cd android
   .\gradlew.bat :app:signingReport   # the "release" variant must show your upload key's SHA-1
   .\gradlew.bat :app:bundleRelease
   ```

   The bundle is written to `android\app\build\outputs\bundle\release\app-release.aab`.

**Upload:**

1. Go to **Test and release → Testing → Internal testing → Create new release**.
2. Upload the `.aab`, add release notes, then **Save → Review release → Start rollout**.
3. On the **Testers** tab, create an email list, copy the opt-in link and open it on each tester's phone with the same Google account. Then install from Play.

**Later uploads to internal testing** can use `npx eas-cli@27.11.0 submit -p android --profile production`. It creates a draft release on the internal track. This needs a second service account with Play Console permission to *release apps to testing tracks*; add it through `eas credentials`. Don't reuse the purchase-verification account from [5.9](#59-service-account-for-purchase-verification).

### 5.8 Create the subscription

Fills `GOOGLE_PLAY_PRODUCT_IDS`, `GOOGLE_PLAY_BASE_PLAN_IDS`, `EXPO_PUBLIC_GOOGLE_PLAY_PRODUCT_IDS` and `EXPO_PUBLIC_GOOGLE_PLAY_BASE_PLAN_IDS`.

1. Go to **Monetize with Play → Products → Subscriptions → Create subscription**.
   - Product ID: `daywrite_pro`. Product IDs are permanent and can never be reused.
   - Name: `Daywrite Pro`.
2. Add base plan `monthly`: auto-renewing, billing period 1 month, price around US$3.99. Use **Set prices** to review local prices. Activate it.
3. Add base plan `yearly`: auto-renewing, 1 year, around US$24.99. Activate it.
4. Optional: add a 7-day free-trial offer to each base plan, with eligibility *new customer acquisition*. The app shows whatever offers Google says the user is eligible for.
5. Keep the four variables at `daywrite_pro` and `monthly,yearly`. If you choose different IDs, change all four to match exactly.

### 5.9 Service account for purchase verification

Fills `GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64` and checks `GOOGLE_PLAY_PACKAGE_NAME`.

1. In [Google Cloud Console](https://console.cloud.google.com), create a project, for example `daywrite-play`. Use the same project for everything Google-related below.
2. In **APIs & Services → Library**, enable **Google Play Android Developer API** and **Cloud Pub/Sub API**.
3. In **IAM & Admin → Service Accounts → Create service account**:
   - Name it `daywrite-play-verifier`. It needs no Cloud roles.
   - Then go to **Keys → Add key → Create new key → JSON**, which downloads the file. Store it outside the repository.
4. In **Play Console → Users and permissions → Invite new users**:
   - Email: the service account's `client_email`, e.g. `daywrite-play-verifier@daywrite-play.iam.gserviceaccount.com`.
   - Under **App permissions**, add Daywrite and grant **View financial data, orders, and cancellation survey responses** and **Manage orders and subscriptions**.
   - Invite. Linking a Cloud project under "API access" is no longer required. New permissions can take up to about 24 hours to take effect.
5. Encode the whole JSON file as one base64 line and copy it to the clipboard:

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\secure\daywrite-play-verifier.json")) | Set-Clipboard
   ```

   Paste it after `GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64=`, with no quotes or spaces.
6. Keep `GOOGLE_PLAY_PACKAGE_NAME=com.ranger10sam.daywritemobile`, unless you renamed the package in [5.2](#52-decide-what-to-do-with-the-package-name).
7. Upload the secrets again (`npx supabase secrets set --env-file .env.server`).

### 5.10 Real-time developer notifications (RTDN)

Fills `GOOGLE_PLAY_RTDN_AUDIENCE` and `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT_EMAIL`.

Google publishes renewals, cancellations and refunds to a Pub/Sub topic. Pub/Sub pushes them to the `google-play-rtdn` function with a signed Google identity token. The function checks that the token's *audience* and *email* match these two secrets exactly.

1. In **Cloud Console → Pub/Sub → Topics → Create topic**, create `play-rtdn`. Untick *Add a default subscription*.
2. Open the topic → **Permissions → Add principal**. Add `google-play-developer-notifications@system.gserviceaccount.com` with role **Pub/Sub Publisher**.
3. Create a second service account, `daywrite-rtdn-push`. It needs **no key**; it is only the identity that signs push requests.
   - Your own user needs **Service Account User** on it; project owners already have this.
   - Pub/Sub's service agent, `service-PROJECT_NUMBER@gcp-sa-pubsub.iam.gserviceaccount.com`, needs **Service Account Token Creator**. Newer projects have this automatically. On the IAM page, tick *Include Google-provided role grants* to check.
4. Open the topic → **Create subscription**:
   - Subscription ID: `play-rtdn-dev-push`.
   - Delivery type: **Push**.
   - Endpoint URL: `https://YOUR_DEV_PROJECT_REF.supabase.co/functions/v1/google-play-rtdn`.
   - Tick **Enable authentication** and choose `daywrite-rtdn-push@YOUR-GCP-PROJECT-ID.iam.gserviceaccount.com`.
   - **Audience**: paste the same endpoint URL. If left blank, Google uses the endpoint URL anyway, but setting it explicitly avoids mismatches.
5. Fill `.env.server`:

   ```env
   GOOGLE_PLAY_RTDN_AUDIENCE=https://YOUR_DEV_PROJECT_REF.supabase.co/functions/v1/google-play-rtdn
   GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT_EMAIL=daywrite-rtdn-push@YOUR-GCP-PROJECT-ID.iam.gserviceaccount.com
   ```

   Upload the secrets again.
6. In **Play Console → Monetize with Play → Monetization setup → Real-time developer notifications**:
   - Topic name: `projects/YOUR-GCP-PROJECT-ID/topics/play-rtdn`.
   - Include subscription and voided-purchase notifications.
   - Click **Send test notification**, then **Save**.
7. In **Supabase → Edge Functions → google-play-rtdn → Logs**, the test should show status 200. A 401 means the audience or email does not match exactly.

The app has **one** RTDN topic. For production, add a second push subscription on the same topic that points at the production function URL with its own audience ([Part 9](#9-production-cut-over)). Each backend ignores purchases it doesn't know.

### 5.11 License testers

1. In **Play Console (all apps) → Settings → License testing**, add the Gmail addresses that will test purchases.
2. Add the same people to the internal-testing email list.
3. Testers see "test card" payment methods, and subscriptions renew on a shortened schedule. Membership of the testing track alone does **not** make purchases free; license testing does.

---

## 6. Optional extras

### 6.1 Google sign-in

Fills `EXPO_PUBLIC_GOOGLE_AUTH_ENABLED`.

Google sign-in goes through Supabase. No `google-services.json`, Android OAuth client or SHA-1 registration is needed.

1. In the Google Cloud project, go to **Google Auth Platform** (also listed as *APIs & Services → OAuth consent screen*) → **Get started**.
   - App name: `Daywrite`.
   - Support email: `hello@formabit.in`.
   - Audience: **External**.
   - Contact email: yours.
2. Under **Branding**:
   - Home page: `https://formabit.in`.
   - Privacy policy: `https://formabit.in/privacy`.
   - Terms: `https://formabit.in/terms`.
   - Authorized domains: `formabit.in` and `YOUR_DEV_PROJECT_REF.supabase.co`.
   - Skip the logo for now; adding one triggers Google's brand verification.
3. Under **Data access**, keep only `openid`, `.../auth/userinfo.email` and `.../auth/userinfo.profile`. These are non-sensitive and need no review.
4. Under **Audience**, click **Publish app** so any Google user can sign in, not only listed test users.
5. Under **Clients → Create client**:
   - Type: **Web application**.
   - Name: `Daywrite Supabase dev`.
   - Authorized redirect URI: `https://YOUR_DEV_PROJECT_REF.supabase.co/auth/v1/callback`.
   - Copy the **Client ID** and **Client secret**.
6. In **Supabase → Authentication → Sign In / Providers → Google**, enable the provider, paste the ID and secret, and save. The client secret lives only in Supabase, never in `.env` or EAS.
7. In `.env`, set `EXPO_PUBLIC_GOOGLE_AUTH_ENABLED=true`, then restart Metro with `--clear`. For EAS builds, set it in each EAS environment that should show the button.
8. Test: **Profile → Sign in → Continue with Google**. Cancel once (nothing should change), then complete sign-in.
9. For production, add the prod redirect URI `https://YOUR_PROD_PROJECT_REF.supabase.co/auth/v1/callback` to the same client, or make a second client. Then configure the prod project's Google provider.

### 6.2 PostHog analytics

Fills `EXPO_PUBLIC_POSTHOG_KEY` and `EXPO_PUBLIC_POSTHOG_HOST`.

1. Sign up at [posthog.com](https://posthog.com) and choose **US** or **EU** cloud. The region is fixed per project.
2. In **Project settings**, copy the **Project API key** (`phc_...`). It is public by design.
3. Fill `.env`:
   - `EXPO_PUBLIC_POSTHOG_KEY=phc_...`
   - `EXPO_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com` or `https://eu.i.posthog.com`, matching the project region.
4. To disable analytics, leave the key blank. Even with a key, nothing is sent until the user opts in inside the app. If you enable it, declare analytics in Play's Data safety form ([7](#7-store-listing-and-app-content)).

### 6.3 Offline Pro signing key

Fills `EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY` and `OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8`.

This lets a verified **production** subscriber keep Pro for up to 48 hours without a connection. License-test purchases never get offline Pro, so this matters mainly for the production backend. You can skip it entirely; online checks still work.

1. Generate a keypair:

   ```powershell
   node scripts/generate-entitlement-key.mjs
   ```

   - It prints `EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY=<64 hex characters>`. Put that line in `.env` or the matching EAS environment.
   - It writes the private key to `.tmp\daywrite-offline-entitlement-secret.env`.
2. Copy the `OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8=...` line from that file into the **same backend's** `.env.server` (or `.env.server.production`), upload the secrets, and redeploy `refresh-entitlement`.
3. Delete the `.tmp` file after storing the value in your password manager. The script never overwrites the file, so delete it before generating a second keypair.
4. Use a different keypair per backend.
5. Keep the line in `.env.server` (rather than uploading the `.tmp` file separately). A blank `OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8=` in `.env.server` overwrites the real secret on the next upload.
6. Changing the public key requires a new app build.

---

## 7. Store listing and app content

### Public web pages

Play requires a privacy policy URL and an account-deletion URL. The repository's `web/` folder contains static pages for `/privacy/`, `/terms/`, `/delete-account/` and `/support/`.

1. Replace the draft placeholders: operator name, jurisdiction, effective date and retention periods.
2. Deploy the folder to `formabit.in` with any static host (Cloudflare Pages, Netlify, Vercel or GitHub Pages).
3. Open each URL in a browser to check it.

### Main store listing (Grow users → Store presence)

| Item | Requirement |
| --- | --- |
| App name | Up to 30 characters, e.g. `Daywrite` |
| Short description | Up to 80 characters |
| Full description | Up to 4,000 characters. Describe Free vs Pro honestly; don't promise results. |
| App icon | 512 × 512 PNG, up to 1 MB. Export it from `assets/brand/icon.png`. |
| Feature graphic | 1024 × 500 PNG or JPG |
| Phone screenshots | 2 to 8; sides between 320 and 3,840 px |
| Category and contact | **Productivity**; email `hello@formabit.in`; website `https://formabit.in` |

### App content (Policy and programs → App content)

| Declaration | What to enter |
| --- | --- |
| Privacy policy | `https://formabit.in/privacy` |
| App access | Choose *All or some functionality is restricted*. Sync, AI and purchases require sign-in. Give the reviewer a pre-confirmed test account on the **production** backend, plus short instructions. |
| Ads | No ads |
| Content rating | IARC questionnaire, category *Utility, Productivity, Communication or Other*. There is no user-to-user sharing. |
| Target audience | 18+ (or 13+). Including under-13s brings in the Families policy. |
| Account deletion | In-app path: **Profile → Account → Delete account permanently**. Web URL: `https://formabit.in/delete-account`. |
| Data safety | See below. |
| Health, financial features, government, news | Answer accurately. Daywrite tracks goals and habits but makes no medical claims and has no financial features. |

Starting point for **Data safety**. Check it against the final privacy policy and the features you actually enable:

| Data type | Collected? | Why | Notes |
| --- | --- | --- | --- |
| Email address | Yes | Account management | Required to create an account |
| Name / profile | Only with Google sign-in | Account management | Comes from Google's basic profile |
| User IDs | Yes | Account management, app functionality | The Supabase user ID |
| Other user-generated content (goals, progress, notes) | Yes, when signed in | App functionality (sync) | Text you submit to AI features goes to OpenAI as a service provider. Disclose this in the privacy policy. |
| Purchase history | Yes | App functionality | Subscription status and Play purchase tokens |
| App interactions | Only if PostHog is configured **and** the user opts in | Analytics | Optional for the user |
| Audio | Review | Speech input | Daywrite uses Android's speech recognition and does not keep raw audio. Declare according to how the device service and your privacy policy describe it. |

Also answer: data is **encrypted in transit** (yes), and users **can request deletion** (yes).

### Technical requirements

- New apps and updates must target **Android 16 (API 36)** since 31 Aug 2026. Expo SDK 58 targets API 36. Confirm in **App bundle explorer** after uploading.
- Requested permissions are `RECORD_AUDIO` (speech input) and `POST_NOTIFICATIONS`. Exact alarms, location and contacts are blocked, so no special permission declarations are needed.

---

## 8. Testing tracks and going live

1. **Internal testing** (up to 100 testers, available within minutes):
   - Use the `play-test` build against the dev backend.
   - Run the full journey in [end-to-end testing §7](end-to-end-testing.md#7-complete-the-test-journey), including license-test purchases.
2. **Closed testing**:
   - Build with production values ([Part 9](#9-production-cut-over)): `npm run build:android`, or a local release with a production `.env.production.local`.
   - Create a closed track release and invite testers by email list or Google Group.
   - New personal accounts need **12+ testers opted in for 14 consecutive days**. Testers who leave early don't count.
   - Then go to **Dashboard → Apply for production access** and answer the questions about your test.
3. **Production**: promote the tested release, preferably as a **staged rollout** (for example 20%). Review can take several days.

Never upload a `play-test` build (test tools enabled, development backend) to closed testing or production.

---

## 9. Production cut-over

1. Create the Supabase project `daywrite-prod`. Repeat [step 1](#1-supabase-development-project), with these differences:
   - **Skip** the development SQL.
   - Confirm the safe defaults:

     ```sql
     select environment, allow_sandbox from public.runtime_settings where id = 1;
     -- expected: production | false
     ```

   - Redirect URLs: `daywrite://auth/callback` and `daywrite://auth/reset-password`. Don't add the localhost URL unless you ship the web app.
2. Create a gitignored `.env.server.production`:
   - a **new production OpenAI key**
   - Brevo values
   - the prod project's own `SEND_EMAIL_HOOK_SECRET` (repeat [step 3.8](#3-brevo-email-and-the-supabase-email-hook) on the prod project)
   - `AUTH_EMAIL_REDIRECT_ALLOWLIST=daywrite://auth/callback`
   - `ALLOWED_ORIGINS=https://formabit.in`
   - the same Play package, products and service account
   - the prod RTDN audience
   - the optional prod offline key
3. Deploy the prod backend, then switch the CLI back to dev:

   ```powershell
   npx supabase link --project-ref YOUR_PROD_PROJECT_REF
   npx supabase db push
   npx supabase secrets set --env-file .env.server.production
   npx supabase functions deploy
   npx supabase link --project-ref YOUR_DEV_PROJECT_REF   # switch the CLI back to dev
   ```

4. Enable the prod Send Email hook, the Google provider (optional), and a second RTDN push subscription to `https://YOUR_PROD_PROJECT_REF.supabase.co/functions/v1/google-play-rtdn`.
5. Create `.env.production.local` with the production **public** values:
   - prod Supabase URL and key
   - product IDs
   - Google auth flag, PostHog values and prod entitlement public key
   - `EXPO_PUBLIC_AI_MODE=remote` and `EXPO_PUBLIC_SHOW_TEST_TOOLS=false`

   Push it to EAS with `env:push --environment production` ([5.6](#56-eas-project-and-build-environments)), or let local release builds pick it up.
6. Build with `npm run build:android` (or the local `bundleRelease`), upload to the closed or production track, and test a real purchase from a non-tester account before a wide rollout.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Sign-up says the confirmation email could not be sent | The hook is enabled but `SEND_EMAIL_HOOK_SECRET` is missing or doesn't match, the Brevo key or sender is wrong, or Brevo blocked the IP. Check the `send-auth-email` logs and Brevo's transactional log. |
| "Unapproved authentication redirect" | The redirect is missing from `AUTH_EMAIL_REDIRECT_ALLOWLIST` or from Supabase Redirect URLs. |
| A function returns "Service configuration is incomplete." | A secret that function needs is blank or wasn't uploaded. Check with `npx supabase secrets list`. |
| "AI goal setup is unavailable" | `AI_PROVIDER` isn't `remote`, the key is missing, or the OpenAI project has no credit or model access. |
| "Google Play service authentication is unavailable" | `GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64` isn't the base64 of the full JSON, or the Play Developer API isn't enabled. |
| "Google Play purchase verification is unavailable" | The service account wasn't invited in Play Console, lacks the two permissions, or the permissions haven't propagated yet (allow up to about 24 hours). |
| RTDN logs show 401 | The audience or service-account email doesn't exactly match the push subscription settings. |
| Play rejects the upload: "signed with the wrong key" | The bundle's upload key differs from Play's. Compare `signingReport` with **App integrity**; for case B, finish the upload-key reset first. |
| "Version code N has already been used" | Raise `android.versionCode` (local builds) or the EAS counter (`build:version:set`). |
| Play says to upload a bundle before creating subscriptions | Upload an internal-testing build first ([5.7](#57-build-and-upload-the-first-bundle-internal-testing)). |
| Billing works on a debug build but not from Play | The tester isn't in **License testing**, or the installed build's package or signing differs from the uploaded one. |

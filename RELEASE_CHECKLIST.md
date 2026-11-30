# Release checklist — unreleased

**Current release status: Blocked — External Configuration Required.** Source implementation and local test evidence do not satisfy the real-service, device, legal and signing gates below.

## Owner configuration

- [ ] Confirm the owner GitHub repository and review the published develop changes before release.
- [ ] Review `TODO.md`, QA evidence and known limitations; resolve all P0 release gates.
- [ ] Provision Supabase in the desired region; configure backups/retention, signed Brevo email hook, verification, reset and allowed deep-link redirects.
- [ ] If Google sign-in is offered, configure the Google OAuth consent screen and web client, enable the Supabase Google provider, and set `EXPO_PUBLIC_GOOGLE_AUTH_ENABLED=true` in the build environment. Test sign-in, cancellation and Google-only account deletion.
- [ ] Review migration; run actual Supabase pgTAP multiuser tests; deploy migrations and all functions. Configure CORS/origins and operational monitoring without private payloads.
- [ ] Configure server provider/model/HTTPS URL/key, per-user quotas and global AI budget plus provider spending cap. Verify real model output rejection, timeout and deterministic fallback.
- [ ] Configure optional offline entitlement signing secret and bundled public key using the documented key generator; secure the private material, plan key rotation and review the 48-hour maximum offline ticket window.
- [ ] Configure direct Google Play Billing product/base plans, server-only Android Publisher service account and authenticated Pub/Sub RTDN. Remove the retired provider's dashboard webhook/credentials. Follow docs/end-to-end-testing.md.
- [ ] Create exactly monthly/yearly recurring Play options, proposed US prices $3.99/$24.99; configure an eligible seven-day trial through Play and let the store determine eligibility/local prices.
- [ ] Verify all purchase/restore/renewal/grace/refund/revocation/transfer flows in the test track. Production server policy must reject sandbox entitlement grants.
- [ ] Configure PostHog only if wanted; verify consent default-off and payload minimization. Define operator data-retention/support/deletion procedures.

## Android application

- [ ] Confirm package `com.ranger10sam.daywritemobile` is available in your Play account (docs/env-and-play-store-setup.md#52-decide-what-to-do-with-the-package-name). Sign every upload with one upload key: a new key from `keytool` or EAS, backed up offline. Confirm its SHA-1 (`.\gradlew.bat :app:signingReport` or `eas credentials`) matches Play's **App integrity → Upload key certificate** after the first upload. Use EAS credentials, or set the local `DAYWRITE_UPLOAD_*` Gradle properties (docs/end-to-end-testing.md#play-signing-and-versions).
- [ ] Initialize the owner EAS project; supply its project ID through `eas init`; configure EAS secrets and environment variables.
- [ ] Confirm version name/code. Source is 2.0.0 / `versionCode: 7`, above the old POC's 1.2.1 / 6. Each upload needs a code higher than Play Console's highest uploaded code. Seed EAS remote versioning (`eas build:version:set`) before auto-incrementing production.
- [ ] Review generated target/compile SDK against current Play requirements and Expo-supported toolchain. Do not infer policy compliance from Expo selection alone.
- [ ] Compile a new development build; verify native module linkage, SQLCipher, notifications, direct Play Billing 9.1.0, R8 and achievement rendering.
- [ ] Test all widgets across launcher sizes, process death, OS delay, reboot, date/timezone change, subscription expiration and account switching.
- [ ] Verify offline writes, secure sessions, encryption behavior and wrong-key recovery on Android, not merely Node SQLite.
- [ ] Complete TalkBack, large text, reduced motion, keyboard, gestures, back-stack and unsaved-edit checks.
- [ ] Measure performance on representative mid-range hardware and larger local histories.
- [ ] Build preview APK, then signed production AAB. Record build IDs, logs and tested commit. No signed AAB is claimed by this task.

## Public release and policies

- [ ] Replace owner-review placeholders in static privacy/terms/deletion/support source with reviewed real operator/jurisdiction/effective-date/retention details.
- [ ] Deploy and verify `https://formabit.in/privacy`, `/terms`, `/delete-account`, `/support`; monitor hello@formabit.in and staff external deletion requests.
- [ ] Route `https://formabit.in/api` only if actual authenticated hosting/proxy is configured and tested. Existing Supabase endpoints remain the default otherwise.
- [ ] Complete Play Data Safety (including Google sign-in account data when enabled), account-deletion disclosures, content rating, store listing, licensed assets and current subscription disclosure requirements.
- [ ] Verify signing credentials/secrets are absent from Git and client bundles. Run final dependency/security checks.
- [ ] Complete internal/closed testing and obtain owner release approval for the exact artifact. Existing Play approval is not a guarantee of update approval.
- [ ] Prepare rollback and monitoring plan; retain database and migration backups.

No release checklist box should be checked solely because mocked tests pass.

## Adaptive revamp release gate

Before releasing the revamp, apply the companion workspace migration, deploy interpret-update, configure/test the actual provider and Auth, and test two-device sync including conflicts and lost responses. Rebuild and install the Android client after microphone/native-module changes. Verify speech permission denial, service absence, cancellation, backgrounding, timeout, repeated capture, SQLCipher migration, widgets, reminders and account switching on hardware. Reconcile store Data Safety and the draft privacy policy with actual speech/AI providers and optional check-in retention. None of these external/device gates is implied by the local source test suite.

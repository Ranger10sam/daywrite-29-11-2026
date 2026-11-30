# Daywrite backend and public pages

The source is implemented; nothing in this folder has been deployed by this task. Local rules-based app mode needs no Supabase or AI credentials. Cloud accounts, synchronization and remote planning require the setup below.

## Provision and deploy

1. Create or choose the owner's Supabase project. Configure its hosting region, backup retention and email delivery. Install the Supabase CLI and Docker for local database testing.
2. Run `supabase start`, `supabase db reset`, then `supabase test db`. The committed pgTAP tests require the local Supabase PostgreSQL/Auth roles and schemas. Run them before production migration.
3. Authenticate the CLI, run `supabase link --project-ref YOUR_PROJECT_REF`, review the migration, and run `supabase db push`.
4. In Auth, enable email/password, email verification and secure email changes. Configure SMTP, password protections and rate limits. Allow `daywrite://auth/callback` and `daywrite://auth/reset-password` redirect URLs. The Android package remains `com.ranger10sam.daywritemobile`.
5. Set client `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Public project keys are not service credentials. Set server `SUPABASE_PUBLISHABLE_KEY` (or the legacy `SUPABASE_ANON_KEY`); Supabase normally supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to deployed functions. Never place service credentials in Expo variables or the repository.
6. Set Edge Function secrets using the Supabase dashboard or a gitignored secrets file: `AI_PROVIDER=mock`, `AI_DAILY_TOKEN_BUDGET=120000`, `ALLOWED_ORIGINS=https://formabit.in`. For remote mode set `AI_PROVIDER=remote`, `AI_MODEL`, `AI_API_BASE_URL` (HTTPS OpenAI-compatible base URL without `/chat/completions`) and `AI_API_KEY`. The mobile remote toggle is `EXPO_PUBLIC_AI_MODE=remote`; the actual provider choice and key remain server-only.
7. Deploy `plan-journey`, `refresh-missions`, `analyze-progress`, `suggest-adaptation`, `rescue-journey`, `generate-insight`, `sync`, `delete-account`, `refresh-entitlement`, and `revenuecat-webhook`. The webhook alone has platform JWT verification disabled; it authenticates its configured secret itself. All user endpoints independently validate the user token with Supabase Auth and use RLS-scoped reads.

## Data model and synchronization

`journeys`, `mission_occurrences`, `progress_entries`, `journey_notes`, `plan_revisions` and `user_preferences` store the validated camelCase local record under `data`, together with server-owned `id`, `owner_id`, `journey_id`, `version`, `updated_at` and `deleted_at`. Metrics, milestones, recurrence rules, dates, breaks and rest days are nested atomically inside the journey rather than duplicated into independently inconsistent tables. Accepted plan changes are retained in `plan_revisions`. No social or public-profile tables are created.

Every private table has RLS. Child records have a composite `(journey_id,owner_id)` foreign key to their owned journey. Clients can read only their own records; mutations go through `apply_sync_operation`, which verifies the authenticated owner, approved entity name, record identity, expected version, parent ownership and Free limit. Direct writes to entitlements, quota reservations, caches, billing events and sync receipts are not granted to clients. Progress entries and plan history are append-only.

`POST /functions/v1/sync` accepts `{operations:[{id,entity,recordId,kind,baseVersion,payload}],cursor:"0"}`. Operation and record IDs are UUIDs; `kind` is `upsert` or `delete`; at most 50 operations are submitted per request. Results are `applied`, `duplicate` or `conflict` and include the server record when present. A conflict with an absent record returns `record:null`. Failed partial batches can be retried: each applied operation and its receipt commit atomically. A numeric, monotonic pull cursor pages through 250 raw owned changes, with `hasMore` to request another page. Pages supplement current owned parent journey snapshots before child records without advancing the raw cursor, and omit obsolete child history whose parent is currently deleted. Owner locks serialize mutation and cursor reads, so a late commit cannot be skipped. Notes conflict explicitly; stale snapshots never overwrite newer server versions. Deletion uses tombstones so another device cannot resurrect a record accidentally.

An authenticated user must explicitly claim/migrate guest data to their Supabase user ID before upload; changing a UI email alone must not transfer data. Switching accounts must clear the prior local session or use isolated storage. The client owns that workflow.

Free users may create four active journeys; archived/completed journeys do not count. Above four active journeys after expiration, server-side editing requires a `freeEditableJourneyIds` selection of at most four owned journeys in preferences. Existing data is retained and can be read, exported or archived.

## AI contract and limits

Each planning endpoint accepts `{journeyId?,goal:{title,category,targetValue,currentValue,unit,startDate,targetDate,sessionMinutes,sessionQuantity?,weekdays,timezone,allowedDates?}}`. The response schema is in `supabase/functions/_shared/schemas.ts`; all client/provider data is validated with Zod. Responses contain a truthful `source`, summary, measurable milestones, at most seven scheduled missions and bounded recommendations. Planning spans are limited to 3660 inclusive calendar dates. An accepted optional `sessionQuantity` controls actual subsequent mission workload and is bounded by remaining units. Only `plan-journey` permits an absent journey ID. Existing journey requests verify ownership. `generate-insight` also requires `current_pro_access()` to confirm a currently verified Pro entitlement under the server's environment policy.

With both client and gateway in remote mode, authenticated `plan-journey` also accepts `{kind:"goal-intake",goal,deadline,availability,today}` from the setup questionnaire. It shares the planning quota, sends only those answers and the reference date to the configured provider, and returns a validated editable draft. Intake answers and drafts aren't written to the AI response cache, and the draft is not saved as a journey until the user reviews and confirms it in the app. In offline or mock mode, use manual setup.

The gateway never writes a proposed AI plan into user records. The UI must preview material changes and record acceptance before applying them. Journal text is never fetched by these endpoints. Only the submitted goal and aggregate completion/missed counts from the latest 30 mission records go to the provider. Rules-based mock output identifies itself as mock. Optional `allowedDates` contains the client's next seven exact scheduled local dates so rest days, custom dates, breaks and every-N recurrence remain authoritative. Reports calculate their numeric summary deterministically and avoid trend predictions with fewer than three outcomes. Rescue returns explicit lighter, extend-deadline, reschedule and pause options; it preserves metrics, lowers near-term effort and explains the tradeoffs. Fitness proposals cannot exceed the existing session duration or the deterministic per-session quantity.

Per UTC day the default server quota is four requests for Free and 30 for Pro, with a per-feature quota of two and 12 respectively. Reused cached responses do not consume another reservation. Cache entries expire after six hours and include model, provider, local date, feature, validated inputs and recent signals in the hash. A global serialized token reservation budget defaults to 120,000 tokens/day. Each request conservatively reserves 12,000 tokens before the provider call and requests at most 1,800 output tokens. Failed calls retain their reservation. There are **zero automatic provider retries**; timeout is 15 seconds. Configure a provider-side spending cap as a second independent bound. The timeout/budget limits need load testing in the chosen deployment region.

## RevenueCat and Play

Create exactly two recurring Google Play base plans, monthly and yearly, with proposed US prices $3.99/$24.99. Configure a seven-day trial as an eligible offer in Play; the store determines eligibility and displayed localized pricing. Link the Play service account to RevenueCat and map both products to the `pro` entitlement. Configure the app to identify customers with their authenticated Supabase UUID before purchase or restore.

Set Edge secrets `REVENUECAT_SECRET_API_KEY` (server REST key) and `REVENUECAT_WEBHOOK_SECRET` (a high-entropy, exact Authorization header value configured in the RevenueCat dashboard). Point the webhook to `/functions/v1/revenuecat-webhook`; include production lifecycle and transfer events. Do not put these secrets in the app. `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` is the mobile SDK public key only.

For every authenticated webhook event, the server queries the current RevenueCat subscriber. It does not infer access from a purchase callback or a webhook event name. Duplicate event IDs are safe; timestamps prevent a slower older lookup from overwriting newer verification. Transfers refresh all registered UUIDs involved. Expiration, refund and revocation therefore follow the authoritative current entitlement. `POST /refresh-entitlement` with `{}` offers an authenticated purchase/restore refresh, limited to five lookups per user per minute. A provider outage preserves the last server record; expiration still fails closed. Pro requires a future expiry and a verification no older than 30 days. Perpetual/local flags cannot grant a recurring entitlement. Production server features reject sandbox entitlements under the default policy described below.

Real purchase, restore, grace-period, refund, expiration and transfer behavior must be verified in Google Play's testing track. No such verification occurred without the owner's accounts and a device.

### Explicit isolated development sandbox policy

The singleton `public.runtime_settings` row defaults to `environment='production'` and `allow_sandbox=false`. Clients have no SELECT, INSERT, UPDATE or DELETE permission on this table. Only the project owner/admin or trusted service role can change its environment and sandbox permission; there is no client settings toggle or importable premium flag. `has_pro` permits a genuine verified `SANDBOX` entitlement only when **both** `environment='development'` and `allow_sandbox=true`. Production plus an accidentally enabled allowance still rejects sandbox, as does development with the allowance disabled. Expired/refunded/revoked provider status never grants access in either environment.

To run the complete Play sandbox upgrade → fifth journey → restore → expiration flow, first choose a **separate development Supabase project**. Verify the dashboard project reference and the testing app's `EXPO_PUBLIC_SUPABASE_URL` point to that isolated project. In that project's owner SQL editor run:

```sql
update public.runtime_settings
set environment = 'development', allow_sandbox = true
where id = 1;
```

Configure that project's RevenueCat server credentials and webhook as above. The webhook preserves the actual `SANDBOX` environment. The no-argument authenticated `current_pro_access()` RPC returns only the caller's effective access; it cannot query another user's entitlement. Journey limits, premium Edge reports and per-user/per-feature AI quotas use the same server policy. It allows Play testing with actual verified sandbox purchases while retaining the production defaults. Global AI token reservations remain bounded.

After testing, reset the isolated project if appropriate:

```sql
update public.runtime_settings
set environment = 'production', allow_sandbox = false
where id = 1;
```

Never enable the development allowance on the production project. Signed offline Pro tickets remain **production-subscription-only**, even in the development project; sandbox server-feature testing uses authenticated live verification. No external project settings were changed by this task.

## Signed offline Pro access

Offline Pro uses an optional signed ticket rather than a local premium flag. After verifying the current RevenueCat subscriber, `/refresh-entitlement` can return `offlineTicket:{payload,signature}`. Both fields are base64url strings. The Ed25519 signature covers the **decoded UTF-8 payload bytes exactly**, without re-serialization. The versioned payload is `{version:1,sub,pro,verifiedAt,expiresAt,aud:"daywrite-offline-v1"}`. `sub` is the authenticated Supabase UUID. Only production subscription status produces `pro:true`; its expiry is capped at the earlier of the verified subscription/grace expiry and 48 hours after verification. False tickets cannot grant access.

Owner setup:

1. Explicitly run `node scripts/generate-entitlement-key.mjs`. It creates `.tmp/daywrite-offline-entitlement-secret.env` using standard Node Ed25519 key generation, refuses to overwrite an existing file, and prints only the public key. No production key has been generated by this task.
2. Add the printed `EXPO_PUBLIC_ENTITLEMENT_PUBLIC_KEY` raw 32-byte public key, encoded as 64 hexadecimal characters, to the mobile build configuration.
3. Import the private file into Supabase Edge secrets, for example `supabase secrets set --env-file .tmp/daywrite-offline-entitlement-secret.env`. Its sole secret is `OFFLINE_ENTITLEMENT_PRIVATE_KEY_PKCS8`, the base64-encoded DER PKCS8 private key. Never add this private value to Expo public configuration. Secure or remove the local private file after provisioning; Git ignore is not file encryption or an access-control guarantee.
4. Redeploy `refresh-entitlement` and rebuild the app with the matching public key. Test a real authenticated purchase/restore refresh, disconnect, restart the app, and verify access expires as expected. Check account switches, sign-out, deletion, wrong keys, altered tickets and clock changes on an Android device.

The client verifies the standard Ed25519 signature, exact audience/version, current owner and bounded time window before saving a ticket in SecureStore. Tickets are excluded from portable backups, import and the ordinary goal database. A missing or invalid signer/public key leaves live HTTPS entitlement checks usable while offline grants fail closed. A changed public key requires a new mobile build; mismatched old tickets fail validation. Key rotation must be coordinated between the server and app.

Revocation, refunds and account deletion cannot invalidate an already issued ticket on an offline device instantly. **The maximum intended offline revocation delay is 48 hours**, shortened by the subscription expiry. Refreshing online uses the authoritative provider state. Device clock and SecureStore behavior require native verification; no claim of tamper-proof enforcement on a compromised operating system is made.

## Deletion, retention and operations

`POST /delete-account` requires `{confirmation:"DELETE"}`, a verified authenticated token and a signed authentication-method timestamp within ten minutes. A token refresh alone does not satisfy recent authentication. Deleting the Auth user cascades active private records; the app must clear local data after confirmed success. Billing subscriptions require separate Google Play cancellation. Owner procedures must define provider-backup expiration, support records and legal-retention exceptions.

Apply a scheduled retention job for expired `ai_cache` entries and old rate-limit buckets. Establish appropriate storage limits and safe retention for append-only change history/receipts before scaling; pruning sync history requires a full-resync protocol and is deliberately not performed automatically. Monitor aggregate error event types without recording goal text, raw provider responses or credentials.

## Public pages

`web/` is a deployable static directory with `/privacy/`, `/terms/`, `/delete-account/`, `/support/` and shared CSS. Deploy to the owner's `formabit.in` hosting after legal/owner review. Serve `index.html` for each directory route; keep security headers such as CSP, HSTS and `X-Content-Type-Options: nosniff` at the host. The deletion request page uses the support mailbox and must be backed by a monitored owner process. Draft notices identify missing operator, jurisdiction, effective-date and retention details. No legal review or public deployment is claimed.

`https://formabit.in/api` is not configured by owning a domain. Until an authenticated reverse proxy with correct routing/CORS is deployed and verified, use the Supabase project function URLs. Never expose a Supabase service key in proxy/browser responses.

## Validation evidence

- `npx --yes deno task --config supabase/functions/deno.json check`: passed on 2026-11-29 against pinned Supabase JS 2.119.2 and Zod 4.6.7 (rerun after changes).
- `npx --yes deno@2.9.6 task --config supabase/functions/deno.json test`: 14 tests passed (eight planner/schema/recurrence/rescue/workload tests, three verified billing/grace-period/webhook-auth tests, and three standard Ed25519 ticket/cap/tamper tests).
- `deno task --config supabase/tests/deno.json smoke`: 53 assertions passed in PGlite 0.6.1 (PostgreSQL 19 WASM), with the migration executed unchanged and minimal Auth/role fixtures. This verifies actual SQL owner isolation, client privilege restrictions, sync idempotence/conflicts, immutable progress, the Free active limit and explicit development-only sandbox authorization. It does not verify concurrent connections, Supabase Auth, the deployed PostgreSQL 17 stack or pgTAP. The installed Windows PostgreSQL 18 server could not run under the environment's administrative user; no server remains running.
- Supabase PostgreSQL migration, pgTAP RLS tests, deployed auth, provider API and RevenueCat webhooks: require the actual Supabase/Docker/external environment; do not equate type-checking with their verification.

Reproduce the checks from the repository root with Deno 2.9.6 installed, or use `npx --yes deno@2.9.6 task --config supabase/functions/deno.json check`, `npx --yes deno@2.9.6 task --config supabase/functions/deno.json test`, and `npx --yes deno@2.9.6 task --config supabase/tests/deno.json smoke`. Separate committed Deno lockfiles pin backend and WASM-test dependencies independently of Expo. `.github/workflows/backend.yml` runs these checks without production secrets. The local SQL suite also verifies expiration, downgrade selection, preservation of all records, per-feature/global quota limits and out-of-order billing non-regrant behavior.

Primary implementation references: [Supabase Edge Auth](https://supabase.com/docs/guides/functions/auth-legacy-jwt), [Supabase JWT claims](https://supabase.com/docs/guides/auth/jwt-fields), [RevenueCat webhook synchronization](https://www.revenuecat.com/docs/integrations/webhooks).

## Adaptive companion gateway and workspace sync

Apply all migrations, including `202611300001_companion_workspace.sql`, and deploy `interpret-update` with the authenticated functions. Use the same server-only AI provider settings and daily reservation budget as planning; interpretation shares the plan-journey quota. Set the app to `EXPO_PUBLIC_AI_MODE=remote` and enable/configure real development Auth to exercise it. No provider keys belong in the client.

The new endpoint receives user-submitted text and bounded roadmap context. It excludes private activity notes, undo snapshots and check-in history by default. Optional check-in context requires the separate sharing preference. Likely sensitive submitted text asks for an explicit AI-processing choice; use private manual entry when you do not want the text sent to the provider. Interpretation requests are not added to the old AI response cache. Returned owner/revision/source metadata is bound by the server, schema validated and reviewed by the app before domain validation and persistence.

`sync_companion_workspace` is an authenticated security-definer RPC with an internal auth.uid() owner, advisory locking, size limits and expected-version comparison. Direct table access is revoked. Same-content retries after a lost receipt do not increment the version again. The app exposes explicit sync and device/cloud comparison in companion Preferences; legacy record sync remains independent. Check-ins, private activity notes and undo snapshots are never sent by this roadmap sync. The SQL smoke harness runs all migrations and companion isolation/CAS assertions under actual PostgreSQL WASM; deployment and multi-device service testing remain separate.

# Changelog

## 2026-12-02 — Journal interaction and welcome flow

- Fixed the date strip's vertical growth and added reduced-motion-aware calendar layout expansion/collapse.
- Unified app modal headers, back/close controls, keyboard avoidance and modal-visible toasts. Today’s Insights card is non-interactive; completed days show journal timelines without a Close day action.
- Added branded Google sign-in before onboarding/home routing while retaining the existing local-development authentication bypass.
- Added five horizontally scrollable journal starters with matching guidance/placeholders, thin input borders, review-only tags and plain tag labels without hashtags.
- Added today-only tag editing, saved-entry source/activity metadata, and rotating homepage headings shorter than 28 characters.

## 2026-12-02 — Mood overview, timelines and tags

- Added selectable 7/30-day mood curves, categorical daily mood summaries, colourful mood distributions and tag-filtered page/day metrics.
- Home and Logs share timestamped journal timelines. Logs starts with a compact week strip and retains an expandable month calendar; Home opens individual pages directly.
- Added reusable/new tag suggestions while typing, reviewable AI tags, saved tag chips and tag metrics. Older entries remain valid without tags.
- Added distinct quick-journal starters, a subtle gradient hero and a right-aligned greeting date. Reduced the entry AI disclaimer to one sentence.

## 2026-12-02 — Private entry mapping and sign-in discovery

- Private reviews use a neutral editable title, put the complete input in What happened, and copy the selected mood into mood/emotions without AI inference.
- Added compact pastel Google sign-in invitations to Home and Settings, hidden for authenticated sessions. Copy explains free AI reflections and accurately describes device-local account journals.
- Nested settings use smaller, tappable Settings / Section breadcrumbs with back navigation preserved.

## 2026-12-01 — Notification access and delivery tests

- Added a dismissible launch/background-return prompt when native app permission or Android's reminder channel is disabled; enable routes to the system prompt or app settings as appropriate.
- Added Settings → Notifications with habit/one-time test notifications after 5 or 15 seconds, status refresh, and cancellation scoped to diagnostic IDs.
- Enabled system notification presentation while foregrounded. Tests use the real reminder channel and never create activities or repeating diagnostic notifications.

## 2026-12-01 — Make space and revisit

- Added optional AI activity proposals with Make space / Just log it, daily habit or one-time reminder selection, and opt-in native device notifications.
- Existing activities can be matched from subsequent voice/text entries; exact supporting excerpts and removable completion selections appear in the review before the final save.
- Added homepage activities with pause/resume and saved, cited revisit connections in review, page detail and Insights. Citations expand inline without additional modals.
- Improved reflection instructions to add grounded value without chatbot questions, mandatory mood confirmation or forced productivity advice.
- Activity creation/completion lives in optional journal metadata, preserving existing entries and making saves retry-safe. No environment, signing or native dependency changes.

## 2026-12-01 — Navigation render audit

- Removed delayed React pressed-state rendering and icon effects from navigation controls, using native Android ripple feedback.
- Prepared tab scenes at startup; removed nested first-mount fades while retaining native stack/modal transitions and review/month-change motion.
- Isolated the homepage editor and root journal runtime, memoized calendar work and grouped Insights data, and stabilized palette objects.
- Expanded navigation regression scenarios. See QA_CHECKLIST.md for source findings and the outstanding browser/device performance checks.

## 2026-12-01 — Immediate tab navigation

- Removed navbar icon animation and replay state, preserving the current SVG shapes, pressed feedback and selected colors.
- Navbar icons now use a plain shared SVG renderer on Android and web, with no animation hooks or motion runtime in that render path. Other icon animations remain unchanged.
- Kept tab scene transitions disabled for immediate switching. Device frame timing still requires validation.

## 2026-12-01 — Floating tab bar stability

- Centered the floating bar in a full-width overlay with responsive width and bottom safe-area spacing.
- Kept the updated icons, moved replay state into individual tab buttons, and removed page fades during tab switches.
- Marked native icon animations as non-interactive and reset stopped animations to their resting scale.
- Added browser regression coverage for centering, rapid switching and repeated active-tab presses; final browser execution remains pending.

## 2026-12-01 — Mood journal MVP reset

- Rebuilt Today, Logs, Settings, onboarding and sign-in around a focused emotional journal with ivory/lavender/peach styling and expressive vector faces.
- Added optional AI extraction of emotions, events and learnings with editable review, plus private saving without AI.
- Added account-isolated journal persistence, a calendar log browser and page detail/deletion.
- Removed former product routes/main components and stopped legacy background feature orchestration.
- Preserved environment variables, provider secrets, dependencies, signing/build settings and historical user data. See docs/journal-mvp.md for deployment and limits.


## 2026-12-01 — Chat modal and navigation corrections

- Moved conversations into a 90% width/height modal with bubbles, a voice/text composer and an internal draft-review step.
- Preserved the originating tab when opening, closing or confirming; focus restores each tab’s own view.
- Added compact paired actions, selected/outline button states, aligned branded headers and default back controls.
- Added a floating bottom bar, animated icons and reduced-motion-aware tab transitions.
- Android no-match/speech-timeout results preserve partial text or end quietly instead of surfacing code 7. Native execution requires a rebuild; no Android build was run.


## 2026-12-01 — Conversation-first experience

- Replaced dashboard navigation clutter with a conversation canvas, account-scoped chat drafts, follow-up questions, compact editable reviews and daily next steps.
- Added Android partial transcript/sound-level events and a three-second silence-stop timer, with one-time OS microphone permission checks.
- Added root/supporting-goal/habit filters, routine cues/rewards, standalone daily habit suggestions, and reviewable travel experiences.
- Added an interactive animated 7/30-day activity view with categorical check-ins and separate goal outcomes.
- Split settings into focused menus and removed generated native outputs/caches from Git tracking.
- No Android build performed. New native voice events require a later rebuild, and the revised AI interpreter needs deployment. See docs/conversation-revamp.md.


## 2026-11-30 — Google-only sign-in

- Replaced email/password forms and service methods with Supabase Google OAuth, PKCE code exchange, Android system-browser return and web same-tab return.
- Added cancellation, duplicate callback and account-change guards. Deletion retains recent-auth/owner checks and requires separate confirmation after Google verification.
- Brevo is optional and unused by Google sign-in; updated setup steps to configure a Web OAuth client and disable the hosted Email provider.
- Added expo-web-browser; Android clients must be rebuilt. Live Google OAuth still requires the owner's Google Cloud and Supabase provider configuration.

## 2026-11-30 — Setup guide for new accounts

- Added docs/env-and-play-store-setup.md: a step-by-step guide that explains where every `.env` and `.env.server` value comes from (Supabase, OpenAI, Brevo, Google Play, PostHog, Google sign-in) and how to make the app Play Store upload ready with a new upload key, EAS, subscriptions, the purchase-verification service account, RTDN, testing tracks and the production cut-over.
- Docs no longer assume the old POC upload keystore or Firebase project; the old key is documented only as a fallback for an existing Play listing.

## 2026-11-30 — Carried over from the previous DayWrite app

- Continued the existing Play listing: version 2.0.0 / versionCode 7 (after the old app's 1.2.1 / 6). Local release builds sign with the existing upload key through user-level `DAYWRITE_UPLOAD_*` Gradle properties. `eas submit` targets the internal track as a draft.
- Restored optional Google sign-in through Supabase OAuth (PKCE, in-app browser session, readable OAuth errors), including Google re-confirmation for deleting Google-only accounts.
- Added a monochrome Android notification icon with brand accent, and a themed-icon monochrome layer.
- The profile screen shows the configured app version instead of a fixed string.
- Fixed Android builds failing with `package com.helloworld does not exist`: the Gradle autolinking cache now also tracks `android/app/build.gradle`, so a cache captured from the prebuild template is regenerated with the real package.

## 2026-11-30 — Real-service development and direct Play billing

- Removed the intermediary billing SDK; added native Google Play Billing 9.1.0, authenticated account binding, server verification/acknowledgement and signed Google RTDN processing.
- Added signed Supabase email delivery through Brevo, configurable PKCE callbacks and cross-tab web verifier handling.
- Configured the private OpenAI gateway with bounded requests, token-budget reservations and isolated development quotas.
- Added separate public/server env templates, non-overwriting setup, local/real-service run modes, Android test build profiles and integration diagnostics.
- Added docs/end-to-end-testing.md with owner configuration and real-service/device acceptance steps. Live credentials, deployment and native purchase verification remain owner setup requirements.

## 1.0.0 — 2026-11-29 (implementation, unreleased)

- Added `npm run dev`, local/physical Android and EAS development build commands, non-overwriting `.env` setup and a development-only opt-in switch for real authentication/email testing.

- Created the Expo application in the existing empty repository, preserving its GitHub remote and Android package.
- Added a pastel semantic design system, bundled licensed fonts, accessible controls, four tabs and detail routes.
- Implemented resumable journey setup, measurements, recurrence, missions, calendar, notes, deterministic progress, insights and reversible Rescue Mode.
- Added local-first storage, durable sync queue, validated mock/remote AI boundaries, secure auth and account deletion, encrypted backup/import preview, and optional achievement sharing.
- Added four native Android widgets, preference-aware local reminders, consent-aware product analytics, RevenueCat billing adapters and server-verified entitlement enforcement.
- Added Supabase migration, owner RLS, authenticated Edge Functions, quota/budget controls, purchase webhook, tests, EAS profiles, CI and policy drafts.
- Real-device, deployed-service, Play purchase and release verification remain explicit release gates.
- Local validation passed: TypeScript/lint/configuration, 147 Vitest tests, two browser E2E scenarios, 14 backend tests, 53 PostgreSQL smoke assertions, fresh registry audit with zero findings, Android prebuild and final Hermes export.

## 2026-11-30 — Adaptive goal companion revamp

- New conversation-first Today, roadmap/Journeys, habit and outcome/consistency/plan-fit views, plus lightweight onboarding.
- Nested goals/checkpoints/actions, completed-book targets, independent book positions, deliverables and increasing/decreasing observations.
- Natural-language mock/remote proposals, editable reviews, atomic confirmation, explicit shared contributions, corrections and guarded undo.
- Capacity-aware next steps, optional mood/energy/availability check-ins, planned breaks, preserved habit schedules and non-inflating streak rules.
- Additive v1-to-v2 migration and v2 backups, with original plans preserved behind existing-plan routes.
- New authenticated interpret-update gateway and owner-isolated CAS workspace RPC with explicit cloud review. Private check-ins/transcript notes are excluded from roadmap sync.
- Android OS speech-recognition source, microphone configuration, cancellation/timeout/cleanup, editable transcripts, and updated widget/reminder adapters. Requires a new native build; Android device execution remains unverified.
- Expanded domain, persistence, service boundary, SQL and browser regression coverage. Current counts and limitations are recorded in QA_CHECKLIST.md.

# Implementation plan

1. Inspect repository and current stable Expo compatibility. The supplied GitHub repository is empty; initialize the app in the existing checkout.
2. Build in parallel: local domain/storage engine, authenticated Supabase backend, native service adapters, and the application UI.
3. Integrate actual local workflows: resumable onboarding, measurable journeys, recurring missions, progress ledger, calendar, rescue, notes, insights and data management.
4. Wire configured remote services, subscriptions, notification scheduling and persistent Android widget snapshots. Keep credential-free use explicit and functional.
5. Run installation, type checking, lint, domain/integration tests, configuration checks and bundling. Resolve failures before recording verification.
6. Record exact external setup/device/release blockers and deliver the working source with honest evidence.

No deployment, purchase validation, device performance, encryption-at-rest, store approval or signed release is assumed from source implementation alone.

## Adaptive revamp implementation — 2026-11-30

1. Audit the pulled develop version and preserve existing plans/native changes. Completed.
2. Add separate roadmap/activity/habit/check-in schemas and deterministic aggregation, proposals, corrections, undo and capacity planning. Implemented; domain/store/SQLite tests added.
3. Replace primary onboarding/Today/Journeys/Insights with the conversational companion, retaining original routes for old records. Implemented; browser reading flow and legacy regressions checked separately.
4. Wire authenticated AI interpretation, Android OS speech recognition, explicit CAS roadmap sync and native presentation adapters. Source implemented; live gateway deployment and actual Android execution remain external validation gates.
5. Run final source/backend/browser checks, record evidence, commit and push develop. Final evidence belongs in QA_CHECKLIST.md.

No sub-agents were used for this revamp. Earlier parallel-work entries describe the original implementation.

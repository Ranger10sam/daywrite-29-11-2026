# Browser end-to-end verification

The web preview exercises the shared React Native journey UI and its browser
persistence adapter. It does not validate Android SQLite, device reminders,
native widget rendering, a Google Play purchase, or a deployed Supabase project.

Final automated run on 2026-11-29: **2 tests passed in 3.8 minutes**, using
Node 24.22.3 and installed Chrome. The first clean bundle took 185 seconds;
the main workflow passed in 3.4 minutes and the Free-limit workflow in 21.6
seconds. Both tests ran against the same fresh Metro instance, started with
`--clear --offline` to avoid external Expo startup checks. No application or
test-selector changes were made during this run. The test-owned preview server
was stopped afterward. The HTML report is
`output/playwright/report/index.html`; final inspected screenshots include
`calendar-mobile.png` and `e2e-insights-desktop.png` in that same output tree.

Use the supported Node runtime, install dependencies, and install a browser:

```sh
npm ci
npx playwright install chromium
npm run test:e2e
```

`playwright.config.ts` reuses a server at `http://localhost:8081`; otherwise it
starts Expo with a cleared Metro cache. If Windows file watching has stopped
invalidating modules during development, stop the old server and run
`npm run web -- --port 8081 --max-workers 0 --clear` before testing. A stale bundle
was observed during this implementation and was identified from its unchanged
Last-Modified timestamp; failed runs against that stale bundle were not counted
as successful verification.

To use an installed Chrome on Windows instead of Playwright's Chromium, set
`PLAYWRIGHT_BROWSER_CHANNEL=chrome` in the test process environment.

`tests/e2e/browser.spec.ts` uses a fresh browser context for each test and creates
data through the interface. It covers first-time onboarding, custom-date keyboard
entry, plan review and creation, persistence after reload, partial progress and
repeat-save deduplication, private note creation/search, a reviewed Rescue Mode
change and undo, completion while offline, reconnection, correct cumulative goal
progress, separate schedule adherence, desktop horizontal overflow, and the
four-active-journey Free limit. It does not inject credentials, fake paid flags,
or write app state directly.

Manual Playwright CLI verification also exercised the actual shared UI at
390 × 844 and 1366 × 900. A goal began at 12 of 40 chapters. Saving two chapters
showed 14 of 40 (35%); completing the same session at a cumulative four chapters
showed 16 of 40 (40%), preserving the earlier work. Insights showed 40% goal
progress separately from 100% adherence for one due session. The private note
was found by search. A lighter plan changed 20-minute sessions to 15 minutes;
undo preserved recorded progress. A full page reload retained the journey and
reflection. The inspected desktop content width equaled the viewport width.

Inspected screenshots are under the ignored `output/playwright` directory:
`onboarding-mobile.png`, `today-mobile.png`, `rescue-mobile.png`, and
`insights-desktop.png`. The automated suite writes a desktop insights screenshot,
failure screenshots, traces, and its HTML report there as well.

The browser checks found and fixed two real ScheduleEditor issues: whitespace
text nodes directly inside a React Native View, and a controlled comma-separated
date input that removed the delimiter before another date could be typed. Its
weekly-frequency engine now honors the selected available weekdays and planned
rest days shown in its editor.

The adaptive revamp adds a third browser scenario covering conversational annual reading setup, a book starting at page 84, reviewed/edited natural-language amounts, corrections and undo, offline absolute-position logging, reload and mobile/desktop layout. All three final Chrome scenarios passed on 2026-11-30; see QA_CHECKLIST.md. Browser speech capture deliberately remains unavailable, so this does not verify Android voice recognition.

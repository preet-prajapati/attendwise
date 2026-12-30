# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/), versioning follows [Semantic Versioning](https://semver.org/).

## [3.0.0] — Final community edition

- Schedule → CSV / Excel now has three fictional templates. Review batch or division labels, common lectures, duplicate rows and clashes before importing. Image scanning retries unclear time headings and splits explicitly labeled parallel labs.
- Profile → Rules includes editable attendance policy examples. Confirm the thresholds with your institution.
- Profile → App adds Hindi and Gujarati for primary navigation and daily marking controls. Detailed tools remain in English.
- Home → Week in 3D compares scheduled and attended minutes. Tap a day to open it or drag the rotation slider. The calendar has interactive satellites and a celebration effect. Pause and reduced motion are supported.
- Keyboard dialog navigation, small-screen layout and screen reader labels have been improved.

Download AttendWise-3.0.0.apk for Android. First use Profile → Data → Backup JSON on your previous installation. Verify the file before uninstalling anything. If a new installation is required, restore your backup and switch to the restored profile.

This is the final planned open-source version. Physical-device and TalkBack verification remain outstanding. No hosted service, paid plan or registration is required for local tracking.

## [2.5.0-beta.1] — 2026-12-30

Open Insights → Outlook and choose a subject. The new on-device model compares three estimates against recent weeks. See which classes are essential to reaching your target, try different absences and review pending marks. Expand the breakdown to check how partial attendance, schedule changes and closures affect your total.

All forecasting is local and free. Estimates depend on the marks and timetable you entered. The repository includes synthetic benchmarks. Physical-device testing is still pending.

Download AttendWise-2.5.0-beta.1.apk for Android. This beta is debug-signed. Export and verify a JSON backup from Profile → Data before removing an older installation. Android may reject an in-place upgrade when the signing certificate changes.

## [2.4.0-beta.1] — 2026-12-30

- Removed Play Billing, subscription checks and paid feature gates. All themes, trip comparisons and leave planning are free.
- Added configurable HTTPS endpoints for optional self-hosted Supabase and classroom links.
- Updated community guidelines and automated versioned APK releases with checksums.

Android beta builds use debug signing. Before uninstalling, export JSON from Profile → Data. If Android rejects an update due to a different signature, verify your backup before removing the old installation. Physical-device testing remains outstanding.

## [2.3.0-beta.1]

- Added offline attendance projections, individual absence planning, Next class widget, class files and optional paired attendance sync.

## [2.2.0-beta.1]

- Added dashboard controls, heatmap, medals, themes, 3D page turns and timetable moves.

## [2.1.0-beta.2]

- Added on-device timetable grid scanning.

## [2.1.0-beta.1] — 2026-12-29

- Added a daily briefing and date comparisons that account for recovery, exam dates and lost class time.
- Added local attendance commands with explicit review and undo. Added English and limited Hinglish planning shortcuts.
- Included newly scheduled subjects in the simulator and retained the selected subject from Home.
- Show the difference from official attendance and prevent older or ambiguous statement imports.

## [2.0.0-beta.2] — 2026-12-29

- Rebuilt onboarding, Home, navigation, timetable tools, Insights and Profile for phones and larger screens.
- Added a draggable 3D calendar with WebGL 2, reduced motion support, a pause control and a CSS fallback.
- Added quick subject forecasts, a swipeable agenda linked to attendance editing, and schedule filters.
- Corrected the chart reference line for custom attendance targets and removed percentage units from absence counts.
- Expanded browser coverage to include the new controls and narrow, desktop and reduced-motion layouts.

## [2.0.0-beta.1] — 2026-12-29

- Fixed recovery calculations, backup remapping, repeated subjects and reversible closures.
- Added quick setup, daily actions, starting balances, calendar changes, leave planning and class QR links.
- Added Android reminders, widget, bundle signing workflow, optional cloud snapshots and Play subscription integration.
- Added mobile browser regression tests and synthetic store previews.

## [0.5.1] — 2026-12-26

### Fixed
- **Gallery access for photo imports** (AI import & OCR photo import): the
  pickers forced the camera directly via `capture="environment"`, so on Android
  (APK and PWA) there was no way to choose an already-saved timetable photo.
  Both modals now offer two explicit buttons — **📷 Take photo** (camera) and
  **🖼️ From gallery** (system picker). Capacitor's WebView only launches the
  camera intent when the `capture` attribute is present; without it the system
  photo/document picker opens, giving full gallery access.

## [0.5.0] — 2026-12-26

### Added
- **AI Attendance Assistant** (`#/assistant`): local-first, deterministic answers
  from your own data — current %, per-subject standing, how many classes you can
  safely miss, how fast you must recover — with optional AI providers for richer
  phrasing. No cloud needed for the core answers; every figure comes from the
  same engine math as the rest of the app.
- **What-if simulator** (`#/whatif`): interactively project your attendance —
  "what happens to each subject if I attend/miss next week?". Shows projected
  percentage, subjects crossing the minimum, and the trend over the simulated
  window. Pure, unit-tested projection core (`src/core/forecast.ts`, 21 tests).
- **Multi-provider AI layer** (`src/ai/`): Gemini, OpenAI, Anthropic and local
  Ollama behind one interface — provider/model pickers, capability detection
  (vision vs text-only; local models are never assumed to see images), API keys
  stored only in this browser's localStorage, timeouts with retry/cancel, and
  graceful fallback when a provider errors.
- **AI Settings** (Settings → "AI & smart tools"): provider, model and key
  management, connection test, and an explicit consent toggle — all opt-in, with
  the offline paths always available.
- **Undo for attendance edits**: a one-tap undo for recent mark/unmark changes
  (`src/core/undo.ts`, 7 tests).

### Tests
- New suites: forecast (21), undo (7), assistant facts (22), AI import (12).
  Full suite: 182 tests.

## [0.4.3] — 2026-12-25

### Fixed
- **AI import vs Google server spikes (503/429)**: instead of failing on
  "model is experiencing high demand", the request now auto-retries after a
  short pause and then rolls through fallback models (gemini-3.5-flash), all
  cancellable and still covered by the 3-minute cap.

## [0.4.2] — 2026-12-25

### Fixed
- **AI import could hang on "Recognising…" forever**:
  - photos are now downscaled to 1600px JPEG before upload (a full-res phone
    photo made the request crawl)
  - Gemini 3.x models request `thinkingLevel: low` (timetable extraction
    doesn't need deep thinking); auto-retries without it on older models
  - hard 3-minute timeout with a friendly message instead of an infinite hang
  - live elapsed-seconds counter and a **Cancel** button while recognising

## [0.4.1] — 2026-12-25

### Fixed
- **AI import model update**: Google retired `gemini-2.0-flash` (HTTP 404 on
  every request). Default model is now `gemini-3.8-flash`, and if a model name
  404s the request is automatically retried once with a known-good fallback.
  The 404 error is also explained in plain language instead of raw API JSON.

## [0.4.0] — 2026-12-25

### Added
- **Opt-in AI timetable import** (Timetable → “✨ AI import”): for dense official
  grids the on-device OCR can't read (time-column layouts, abbreviation legends),
  this sends the photo to Google Gemini **with the user's own API key** and turns
  the JSON answer into the same validated rows as CSV/OCR import. Pure, unit-tested
  reply parser (`src/core/aiImport.ts`, 12 tests); key stored only in this browser's
  localStorage; clearly labeled opt-in — the offline OCR path stays the default.
- PWA icons (192/512 PNG + apple-touch-icon) so the app installs properly on Android
  and iOS home screens

## [0.3.0] — 2026-12-25

### Added
- **CSV timetable import** (Timetable → “Import CSV”): download a template, paste or upload a
  spreadsheet export, preview every row, and import in one step. Flexible parsing (Mon…Sun or 1–7,
  24h or AM/PM times, quoted cells, header optional). Rows are matched to existing subjects by
  name or code; unknown subjects can be auto-created or skipped. Overlap warnings before saving.
  Pure, unit-tested parser (`src/core/csvImport.ts`, 15 tests)
- **Streaks & gentle nudges** (Home card): clean-day streak counter and best run, plus up to three
  non-judgmental, local-only nudges (streak celebration, near-miss subject goal distance, unmarked
  today). Nothing new is stored and nothing leaves the device. Pure, unit-tested
  (`src/core/streaks.ts`, 14 tests)
- **Exam-eligibility calculator** (Analytics → “Exam eligibility”): pick a defaulter-rule preset
  (My policy / Standard 75-65 / Strict 80-75 / Lenient 65-50) and see per-subject verdicts
  (eligible / at-risk / ineligible / no data), the reasons, and how many more classes are needed
  to become eligible. Pure, unit-tested (`src/core/eligibility.ts`, 13 tests)
- **Printable/PDF semester report** (History → “🖨 Print / PDF report”): a formatted, print-first
  semester sheet with summary, subject-wise table and a declaration/signature block for records
  submission; choose “Save as PDF” in the print dialog. Pure, unit-tested HTML builder
  (`src/core/reportPrint.ts`, 10 tests)
- **Per-subject policies** (subject form → “Custom policy for this subject”): override the unit
  mode (e.g. labs count per session while lectures count per hour), period length, or the
  min/warning/defaulter thresholds for a single subject. Subject dashboards, breakdowns, the
  eligibility calculator and the print report all honour overrides; the semester overall stays
  on the profile policy. Pure merge helper (`policyForSubject`), 10 new tests
- **Photo timetable import (on-device OCR)** (Timetable → “📷 Import photo”): snap a photo of a
  printed timetable, Tesseract runs fully on-device in a web worker (the image never leaves the
  phone), and the recognised text is shown in an editable preview before the same import flow as
  CSV. Engine code is lazily loaded; works offline after first use. (`src/components/OcrImport.tsx`,
  shared `useRowImport` hook)

### Changed
- `addSubject` now resolves to the new subject id (used by CSV import)

## [0.2.0] — 2026-12-25

### Added
- In-app onboarding tour for first-time users (re-playable from Settings)
- Partial-attendance quick slider on the marking sheet
- Week-at-a-glance card with swipe navigation and inline day marking
- Optional weekly summary reminder (day-of-week configurable, local-only)
- Missing PWA icons (192/512/apple-touch) so install prompts and home-screen tiles show the app icon
- Capacitor wrapper + Android debug APK; `android.yml` builds and attaches the APK to GitHub Releases on `v*` tags

## [0.1.0] — 2026-12-25

Initial public release.

### Added
- Duration-weighted attendance engine (unit modes: minutes, periods, sessions, hours)
- Configurable policy per profile: minimum %, warning %, grace units, cancelled-session and partial-attendance handling
- Multi-profile support with isolated data (Dexie/IndexedDB, versioned schema + migration)
- Timetable editor with effective-from dating, weekday scheduling, college open/close window
- Calendar: month view with per-day status, holiday and session-cancellation events
- Fast daily marking flow with draft persistence and edit audit trail (editedCount)
- Per-subject breakdown, weekly trends and attendance history pages
- Recovery calculator (sessions needed to reach minimum) and attendance projections
- JSON backup export/import and per-record CSV export
- Installable offline PWA (service worker, web manifest), light/dark themes, mobile-first UI
- Unit test suites for engine and calendar (32 tests)
- Documentation: PRD, architecture, database schema, tech-stack rationale

[0.1.0]: https://github.com/preet-prajapati/attendwise/releases/tag/v0.1.0
[0.2.0]: https://github.com/preet-prajapati/attendwise/releases/tag/v0.2.0
[0.3.0]: https://github.com/preet-prajapati/attendwise/releases/tag/v0.3.0

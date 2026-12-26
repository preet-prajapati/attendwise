# AttendWise Roadmap (Phase 9 — future development)

These enhancements are planned but deliberately **do not block the core product** (spec rule: "Do not let future enhancements delay the completion of the core product"). Ideas and issues are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## v0.2 — polish

- [ ] Screenshots/GIF demo in README
- [x] In-app onboarding tour for first-time users
- [x] Partial-attendance quick slider (attended minutes) on the marking sheet
- [x] Week-at-a-glance swipe navigation
- [x] Optional weekly summary reminder (day-of-week configurable)

## v0.3 — power features

- [x] Timetable import from spreadsheet (CSV) — parser + preview dialog + template download
- [x] Timetable import from image (OCR) — on-device tesseract.js (WASM), LINE + GRID layouts, editable-text preview before importing
- [x] Multiple policies per subject (e.g. labs vs lectures weighted differently) — per-subject policy overrides on unit mode + thresholds, honoured by dashboards, eligibility and the print report
- [x] Exam-eligibility calculator using college-specific defaulter rules — rule presets + per-subject verdicts on Analytics
- [x] Opt-in AI timetable import — Google Gemini vision with the user's own API key (BYO), strict-JSON output validated by the shared import pipeline; on-device OCR remains the default (added beyond the original plan to cover dense official grid timetables; expanded to Gemini/OpenAI/Anthropic/Ollama in v0.5)
- [x] Streaks and gentle nudges (non-judgmental, local-only)
- [x] Printable/PDF semester report for records submission — print-first HTML sheet (Save as PDF) from History

## v0.4 — AI import hardening

- [x] Photo auto-downscaling before upload (1600px JPEG) — faster, cheaper requests
- [x] Hard timeout, live elapsed counter and cancel button — no more "stuck at recognising"
- [x] Gemini 3.x low-thinking mode with auto-retry for older models
- [x] Stricter JSON validation with a rejected-slots preview before import

## v0.5 — AI assistant & forecasting

- [x] **AI attendance assistant** (`#/assistant`) — deterministic, local-first answers from your own data (current %, recovery needed, safe-absence allowance), optional AI providers for richer phrasing
- [x] **What-if simulator** (`#/whatif`) — project attendance if you attend/miss next week; pure, unit-tested projection core (`src/core/forecast.ts`)
- [x] **Multi-provider AI layer** — Gemini, OpenAI, Anthropic and local Ollama behind one interface; BYO keys stored only on-device, capability detection (vision vs text), fully opt-in
- [x] Undo stack for attendance edits (`src/core/undo.ts`)
- [x] Gallery picker for photo imports (v0.5.1) — "Take photo" + "From gallery" buttons instead of camera-only

## v1.0 — reach & sync (optional by design)

- [x] **Android app** — Capacitor wrapper over the PWA; debug APK published via GitHub Releases (`android.yml`, tag `v*` builds and attaches it automatically)
- [ ] **Encrypted cloud backup** — user-held key, zero-knowledge design; explicitly opt-in
- [ ] **Multi-device sync** — CRDT-style merge of local data once a sync backend exists
- [ ] Timetable sharing between students (read-only links, no personal data)

## v1.x — ecosystem

- [ ] College-authorized attendance integrations (institution API partnerships)
- [ ] Additional calculation policies contributed by the community
- [ ] Localization (first targets: Hindi, Spanish, Arabic)
- [ ] Accessibility audit pass (screen readers, contrast, reduced motion)

## Explicit non-goals

To protect the privacy promise, AttendWise will **never** add:

- Telemetry, analytics, or tracking of any kind
- Accounts or mandatory sign-in
- Advertising
- Server-side storage of student records (cloud features are optional, encrypted, user-keyed)

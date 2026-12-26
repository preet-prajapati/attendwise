# AttendWise

![CI](https://github.com/preet-prajapati/attendwise/actions/workflows/ci.yml/badge.svg)
![Android APK](https://github.com/preet-prajapati/attendwise/actions/workflows/android.yml/badge.svg)
![Latest release](https://img.shields.io/github/v/release/preet-prajapati/attendwise)

**Open-source, duration-weighted attendance tracker for college students. Local-first PWA — no account, no server, your data stays on your device.**

### 📱 [Try the live app → preet-prajapati.github.io/attendwise](https://preet-prajapati.github.io/attendwise/)

Open it on your phone and use your browser's "Add to Home Screen" to install it as an app.

Many colleges compute attendance as *attended sessions ÷ conducted sessions*, but lecture lengths vary — missing a 45-minute lab hurts differently than missing a 90-minute lecture. AttendWise weights attendance **by minutes**, so your percentage reflects real time in class.

## Features

- ⏱️ **Duration-weighted attendance** — percentages computed from attended minutes ÷ conducted minutes, with configurable unit modes (minutes, periods, sessions, hours)
- 🎓 **Multi-profile** — separate colleges, semesters, or academic years, each with its own subjects, timetable and policy
- 📐 **Policy engine** — minimum percentage, warning threshold, grace units, cancelled-session handling, partial-attendance rules
- 🚑 **Recovery calculator** — exactly how many upcoming sessions you must attend to reach the minimum, plus "what if I miss the next one" projections
- 📅 **Timetable & calendar** — weekly timetable, month calendar with per-day status, holiday/cancelled-session events
- 📷 **Timetable import** — CSV spreadsheets or photos taken with the camera **or picked from the gallery** (on-device OCR by default), plus an optional ✨ AI import (Gemini, OpenAI, Anthropic, or local Ollama — your own API keys) for dense official grid timetables; everything goes through the same validated preview pipeline
- 🤖 **AI attendance assistant** — ask questions about your own attendance in plain language; deterministic, local-first answers with optional AI providers for richer phrasing
- 📈 **What-if simulator** — project what happens if you attend or miss next week: projected percentage per subject, who drops below the minimum, and the trend over the simulated window
- 📊 **Analytics** — per-subject breakdown, weekly trends, attendance history with edit audit trail
- 📴 **Offline-first PWA** — everything in IndexedDB (Dexie); installable, works with no network
- 🤖 **Android APK** — [download the latest debug APK from Releases](https://github.com/preet-prajapati/attendwise/releases) (no build tools needed) or install the PWA from the browser
- 💾 **Backup & restore** — JSON export/import of a full profile, CSV export of per-session records
- 🌗 **Light & dark themes**, mobile-first UI
- 🔒 **Local-first** — zero telemetry, zero backend, data never leaves your device (the optional AI features are the one exception: opt-in only, send the photo/prompt to your chosen provider with your own key, never stored)

## Quick start

```bash
npm install
npm run dev        # development server → http://localhost:5173
```

Production build:

```bash
npm run build      # outputs installable PWA in dist/
npm run preview    # serve the production build locally
```

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Vite dev server with hot reload |
| `npm test` | Run all vitest suites (engine, calendar, imports, forecast, assistant, …) |
| `npm run test:watch` | Tests in watch mode |
| `npm run build` | Type-check + production build (PWA) |
| `npm run preview` | Serve `dist/` locally |

## Tech stack

- **React 18 + TypeScript** — UI, fully typed
- **Vite 6 + vite-plugin-pwa** — build tooling, service worker, web manifest
- **Dexie 4 (IndexedDB)** — the only module doing I/O; versioned schema with migrations
- **Vitest** — unit tests for the calculation engine and calendar expansion
- **No backend** — local-first by design

Architecture decisions and folder structure: [docs/TECH_STACK.md](docs/TECH_STACK.md) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Documentation

- [docs/PRD.md](docs/PRD.md) — product requirements
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — system design, folder layout
- [docs/DATABASE.md](docs/DATABASE.md) — schema, indexes, migrations
- [docs/TECH_STACK.md](docs/TECH_STACK.md) — technology decisions
- [docs/MAINTAINING.md](docs/MAINTAINING.md) — deployment, releases, maintenance procedures
- [ROADMAP.md](ROADMAP.md) — future development plans and non-goals
- [CHANGELOG.md](CHANGELOG.md) — release notes

## How attendance is calculated

The engine (`src/core/engine.ts`) is pure and UI-independent:

1. Every timetable entry expands into concrete dated sessions within a range (weekdays + holiday/cancelled events).
2. Each session converts to **abstract units** per the policy's `unitMode` (e.g. 60 minutes = 1 unit in `minutes` mode).
3. `attendedUnits / conductedUnits` gives the percentage; status thresholds come from the policy (`minPercent`, `warningPercent`).
4. The recovery planner greedily counts upcoming non-cancelled sessions until the deficit is covered.

All logic is covered by unit tests in `tests/`.

## License

MIT — see [LICENSE](LICENSE).

## Contributing

Bug reports, feature requests and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

# AttendWise — Architecture

## 1. Architectural Decision: Local-First PWA (MVP)

AttendWise is built as a **local-first Progressive Web App**. All user data is
stored on the student's own device in an IndexedDB database (via Dexie.js).

**Why local-first for the MVP:**

1. **Privacy first** — attendance data is sensitive; no account is required to
   use the app, and no student data ever leaves the device by default.
2. **Zero deployment cost & zero backend fragility** — a static build can be
   hosted on any static host (GitHub Pages, Cloudflare Pages, Netlify) with no
   server to maintain, no auth secrets to leak, and no database to lose.
3. **Offline by definition** — students mark attendance on their phone, often
   with poor connectivity. Local-first makes offline the normal case instead of
   an add-on.
4. **Future cloud sync path is preserved** — every record carries a stable UUID,
   an `updatedAt` timestamp and a `profileId`. The storage layer is isolated
   behind a repository interface (`src/core/db.ts`), so a cloud backend
   (Supabase/Postgres, or any REST API) can be added later as a *sync adapter*
   with last-write-wins + conflict logging, without touching the UI or the
   calculation engine.

**Consequences:** accounts (Section 11 of the spec) are implemented as local
profiles with data isolation per profile inside the device database. Email/Google
authentication is a documented Phase-9 item that requires a backend; we do not
fake it now.

## 2. Layered Structure

```
src/
  core/            # PURE business logic — no React, no DOM, fully unit-tested
    types.ts       # All domain entities & enums
    engine.ts      # Attendance calculation, status, recovery, projection
    calendar.ts    # Working-day resolution, special days, session expansion
    db.ts          # Dexie/IndexedDB schema + repositories (the only I/O layer)
    draft.ts       # Local draft persistence for in-progress marking
    export.ts      # CSV / JSON export & printable report data
    aiImport.ts    # Strict JSON validation for AI timetable imports
    forecast.ts    # Pure what-if projection math (v0.5)
    undo.ts        # Session-scoped undo stack for attendance edits (v0.5)
  ai/              # Opt-in AI layer (v0.5) — never required for core features
    settings.ts    # Provider/model/key config (localStorage, BYO keys only)
    providers/     # Gemini, OpenAI, Anthropic, Ollama adapters + capability detection
    assistant/     # Deterministic local answer engine (facts.ts) + phrasing layer
  components/      # Reusable UI components (cards, charts, badges, modals,
                   #   import wizards)
  pages/           # Routed screens (Onboarding, Dashboard, Subject, History,
                   #   Analytics, Settings, Assistant, WhatIf, AISettings)
  state.ts         # Lightweight app store (React context + repository hooks)
  styles.css       # Design system (CSS custom properties, light/dark themes)
  main.tsx, App.tsx
 tests/            # Vitest unit tests (12 suites): engine, calendar, imports,
                   #   eligibility, streaks, forecast, undo, assistant facts
```

**Hard rule (spec §7):** all attendance math lives in `core/engine.ts`,
`core/calendar.ts` and `core/forecast.ts`. No component ever recomputes
percentages on its own.

## 3. Data Flow

1. UI actions (mark present/absent, edit timetable…) call repository functions
   in `core/db.ts`, which persist to IndexedDB inside a Dexie transaction.
2. Components read normalized state and pass it to the pure engine functions.
3. The engine returns immutable result objects (attended/conducted/percent/
   status/recovery) that components render directly.
4. Timetable *templates* and *attendance records* are stored separately. When a
   session is materialized into an attendance record, the record copies the
   date, subject name snapshot, scheduled times and duration. Editing the
   timetable therefore never rewrites history (spec §15, Test K).

## 4. Session Expansion Model

- A **weekly timetable** holds entries per weekday with an `effectiveFrom`
  date, so a new semester timetable can be added without deleting the old one.
- `calendar.expandSessions(from, to, config)` turns timetable templates +
  calendar events into concrete `ScheduledSession`s:
  - weekly holidays and non-working days produce nothing;
  - a *special working day* uses the special timetable (or the special day's
    override) and never mutates the weekly pattern;
  - *cancelled* sessions/days are emitted with `cancelled = true` and are
    excluded from conducted units but shown in history;
  - sessions without an attendance record stay `unmarked` (pending) — never
    silently counted as present or absent (Test G).

## 5. Weighting Model

`Policy.unitMode` selects the unit of account:

| Mode     | Conducted weight of a session        | Attended weight            |
|----------|--------------------------------------|----------------------------|
| `hours`  | durationMinutes / 60                 | attendedMinutes / 60       |
| `periods`| durationMinutes / periodLength       | attendedMinutes / periodLength |
| `sessions`| 1                                   | 1 (partial => attendedFraction) |

The engine consumes the mode and never hardcodes it. Partial attendance
(fractional `attendedMinutes`) is supported globally but only *offered* in the
UI when `Policy.allowPartial` is true (spec §5.4).

## 6. Frontend Architecture

- **React 18 + TypeScript + Vite** SPA, delivered as an installable PWA via
  `vite-plugin-pwa` (Workbox service worker, offline shell caching).
- **No heavyweight UI kit** — a hand-rolled CSS design system (custom
  properties, light/dark via `data-theme`, mobile-first) keeps the bundle
  small and the visuals fully controllable.
- **Charts** are small dependency-free SVG components (trend line, subject
  bars, monthly bars) — readable, accessible, no chart-lib lock-in.
- **Routing** is hash-based and dependency-free (few screens; keeps PWA and
  any future Capacitor/Android shell trivially static).
- **State**: React context + repository reads after each mutation; the
  calculation engine is invoked in a `useMemo`, guaranteeing a single source
  of truth.

## 7. Security & Privacy (local-first posture)

- No credentials, tokens or personal data leave the device; nothing is
  committed to the repo (`.gitignore`, no `.env` secrets — see `.env.example`).
- IndexedDB data is scoped by `profileId`; every repository query filters by
  the active profile (Test L logic lives in `core/db.ts` scoping helpers).
- All user input rendered in React (auto-escaped ⇒ XSS-safe); Dexie uses a
  parameterized query API (no raw SQL ⇒ injection-safe).
- Export files are generated client-side; users are warned before deleting a
  profile (destructive action requires typed confirmation).
- Future cloud sync will add: HTTPS-only, argon2 password hashing or OAuth,
  per-user row-level security, rate limiting, CSRF tokens (see TECH_STACK.md).

## 8. Testing Strategy

- **Vitest** unit tests for the pure core: Scenarios A–K from spec §18 plus
  recovery math (J), timetable-change immutability (K) and profile scoping
  helper (L).
- Later suites extend the same pure-core rule: CSV/AI/OCR import parsing &
  validation, eligibility rules, streaks, the what-if forecast core (21 tests),
  the undo stack and assistant facts — 12 suites, 182 tests in total.
- Browser verification of key workflows (onboarding → marking → dashboard).
- `npm run build` must succeed; tests must actually run (never marked passed
  without execution).

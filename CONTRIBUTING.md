# Contributing to AttendWise

Thanks for considering a contribution! AttendWise is a local-first, student-friendly attendance tracker; contributions that keep it simple, fast and private are especially welcome.

## Ground rules

- **Local-first always.** No network calls, no telemetry, no accounts. If a feature needs a server, it probably doesn't belong here.
- **Student data stays private.** Never add analytics or logging of personal data.
- **Keep the engine pure.** Everything in `src/core/` must stay free of React/DOM/IndexedDB dependencies so it stays testable.
- **Mobile-first.** The UI is used mostly on phones; check layouts at narrow widths.

## Getting started

```bash
git clone <repo>
cd attendwise
npm install
npm run dev
```

## Before you open a pull request

1. `npm test` — all suites must pass (calculation-engine changes need new tests).
2. `npm run build` — must complete with zero TypeScript errors.
3. Keep changes focused: one bug fix or one feature per PR.
4. Describe *what* and *why* in the PR description.

## Project layout

- `src/core/` — pure business logic: types, calendar expansion, attendance engine, Dexie persistence, export/import
- `src/pages/` — route-level pages
- `src/components/` — reusable UI
- `src/state.tsx` — React context/store
- `tests/` — vitest suites
- `docs/` — PRD, architecture, database schema, tech-stack rationale

## Reporting bugs

Open an issue with: what you did, what you expected, what happened, browser + OS, and (if calculation-related) the policy settings and a sample of your records (no personal data needed — the app is local).

## License

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).

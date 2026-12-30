# Contributing to AttendWise

Start with a [roadmap item](ROADMAP.md) or a reproducible issue. An anonymized timetable layout, a keyboard navigation fix or a regression test for a college rule can all help.

## Local development

Install Node 22, npm and Git. Fork the project, then replace YOUR-USERNAME below.

```sh
git clone https://github.com/YOUR-USERNAME/attendwise.git
cd attendwise
git switch -c fix-calendar
npm ci
npm run dev
```

Open the local address printed by Vite. Use fictional subjects. You can leave all environment settings blank. For connected builds and Android prerequisites see [Maintaining](docs/MAINTAINING.md).

## Before a pull request

1. Explain the behavior you changed and how to reproduce it. Keep unrelated refactoring separate.
2. Add a test in `tests/` for calculation or persistence changes. Cover cancellations, partial attendance and subject rules where relevant. Browser journeys live in `e2e/`.
3. Run the checks below. For UI changes also try a narrow screen, keyboard navigation and reduced motion. State what you could not test.
4. Push your branch to your fork and open a pull request against main.

```sh
npm test
npm run build
npx playwright install chromium
npx playwright test
```

Keep calculation functions independent of UI and persistence. Put UI in `src/components` or `src/pages`. Keep tracking usable offline. Make network services opt-in and explain what data leaves the device. Never include personal records, real screenshots with identifiers, API keys or signing material.

Read the [conduct guidelines](CODE_OF_CONDUCT.md) and use [private reporting](SECURITY.md) for vulnerabilities. Contributions are under the existing [MIT license](LICENSE).

# AttendWise — Technology Stack

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript 5 | Type-safe domain model for attendance math; fewer runtime bugs in the most important code path. |
| UI framework | React 18 | Stable, huge ecosystem, best PWA/Android-wrapper (Capacitor) story. |
| Build tool | Vite 6 | Fast dev server, first-class PWA plugin, static production output. |
| Storage | IndexedDB via Dexie.js 4 | Reliable persistent client storage; transactions; works offline; schema migrations built in. |
| State | React context + hooks | Small app surface; avoids Redux-level ceremony (spec: no overengineering). |
| Styling | Hand-rolled CSS design system | Full control of light/dark themes, mobile-first, zero dependency risk. |
| Charts | Custom SVG components | Readable, accessible, ~0 kB dependency cost. |
| PWA | vite-plugin-pwa (Workbox) | Installable, offline shell, background-safe. |
| Testing | Vitest | Native ESM/TS support, fast, same config as Vite. |
| Lint/format | ESLint + Prettier | Standard. |
| Hosting (future) | GitHub Pages / Cloudflare Pages (static) | Free tier, HTTPS included; app is fully static. |
| Future cloud sync | Supabase (Postgres + RLS) or any REST API behind a sync adapter | Documented in ARCHITECTURE.md §1; not required for MVP. |
| Future Android | Capacitor wrapping the same PWA build | Core engine is framework-free and reusable as-is. |

**Rejected options:** Next.js/SSR (no server benefit for local-first),
Firebase (proprietary lock-in vs. open-source goal), Redux (unnecessary),
heavy UI kits (bundle bloat, theming friction), Chart.js (unnecessary weight
for three simple chart types).

**Version pinning note:** packages are installed from the npm registry at
build time with caret ranges on major-stable versions; `package-lock.json` is
committed for reproducible installs.

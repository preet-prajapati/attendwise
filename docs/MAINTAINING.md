# Maintaining AttendWise (Phase 8 — maintenance procedures)

## Deployment

- **Production** is GitHub Pages: every push to `main` runs CI (type-check → tests → build) and deploys `dist/` automatically.
- **Live URL:** https://preet-prajapati.github.io/attendwise/
- **Rollback:** revert the offending commit and push (`git revert <sha>`), or re-run an older successful workflow from the Actions tab (⋯ → Re-run jobs). Pages serves the latest successful deploy.
- **Verify after deploy:** open the URL, check the console for errors, confirm the service worker updated (DevTools → Application → Service Workers).

## Releases

1. Bump `version` in `package.json` (or `npm version x.y.z --no-git-tag-version`, which also syncs the lockfile).
2. Add a `## [x.y.z] — date` section to `CHANGELOG.md` under `## [Unreleased]`, keeping entries newest-first.
3. Commit, then tag and push both: `git tag vX.Y.Z && git push origin main && git push origin vX.Y.Z`.
4. CI does the rest automatically:
   - `ci.yml` (on `main`) — type-check → tests → build → deploys `dist/` to GitHub Pages.
   - `android.yml` (on `v*` tags) — builds the Capacitor debug APK and **creates the GitHub Release itself**, attaching `AttendWise-<version>-debug.apk` with its SHA256 in the notes. No manual release creation needed.
5. Verify: Actions tab green, the release page lists the APK, and the live PWA bundle hash matches `dist/assets/`.

## Data safety (user-facing)

AttendWise stores everything in the browser's IndexedDB — **the app cannot recover a user's data for them**. Encourage users to export JSON backups (Settings → Backup JSON) after big changes, especially before clearing browser data or switching phones. Restoring a backup replaces the current profile data.

## PWA cache updates

The service worker precaches the build. After a deploy, users get the new version on their next visit (or when they close all tabs). If a stale version is ever reported, "Add to Home Screen" reinstall or clearing site data fixes it — the app prompts nothing destructive automatically.

## Dependencies

- `npm outdated` monthly; update patch/minor versions freely, majors only with tests passing.
- The dependency surface is intentionally tiny (React, Dexie, Vite, PWA plugin, tesseract.js, Capacitor) — keep it that way.
- CI (`.github/workflows/ci.yml`) fails the build on type errors or test failures; never merge with a red CI.

## Browser support

Tested targets: modern Chrome/Edge (Android + desktop), Safari (iOS ≥ 15). The app uses standard APIs only (IndexedDB, Notification, Service Worker). If a feature needs a polyfill, prefer dropping it over adding weight.

## Incident checklist

1. Is CI red? → fix forward; Pages still serves the last good deploy.
2. Calculation wrong? → reproduce in `tests/engine.test.ts` first (the engine is pure — add a failing test, then fix).
3. Storage/schema bug? → bump the Dexie version and write a migration in `src/core/db.ts`; document it in `docs/DATABASE.md`.

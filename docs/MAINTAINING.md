# AttendWise Open Source Edition release guide

The default build works offline after installation. No account or cloud setup is required. Every feature is free.

## Publish a GitHub build

1. Align the beta version in package.json, package-lock.json and android/app/build.gradle. Increment the Android version code. Add a matching heading such as `## [2.4.0-beta.1]` and release notes to CHANGELOG.md.
2. To publish, change `.github/release-version` to that version on main. The workflow accepts versions like `3.0.0` or `2.4.0-beta.1`. Only the latter is marked as a prerelease. Run it manually on main to retry a failed build. Use a fresh version for changes after publication.
3. The release workflow builds without cloud variables, tests the browser and Android versions and publishes an APK, CERTIFICATE.txt and SHA256SUMS.txt. The APK uses private signing if all four signing secrets described below are configured. With none configured it uses debug signing. An incomplete signing setup fails the job. GitHub provides source archives for the corresponding tag. The last step downloads the APK anonymously and compares bytes. The workflow needs permission to create releases. Forks must be public to pass the anonymous check.
4. Check the download and update the README links. Export JSON before changing a debug installation. Stable releases will need a persistent private signing key.

## Final verification checklist

- Check the published certificate and SHA256SUMS.txt. Retain a separately secured copy of the signing key for any future updates.
- Run Android installation check in Actions for a clean offline launch, reinstall, larger fonts and widget registration on an API 34 emulator.
- On a physical phone, export a fictional profile from an earlier version. Check the JSON file, install the new build, restore it into a separate profile, then compare marks, cancellations, dates and balances.
- With TalkBack on, traverse the week, mark a class, undo it, and enter and close a dialog. Check text scaling and animations disabled. Verify real reminders offline and after reboot and place both widgets on the home screen.

## Verify a checkout

Use Node 22, npm, JDK 21 and Android SDK 36.

```sh
npm ci
npx tsc --noEmit
npm test
npm run build
npx playwright install chromium
npx playwright test
npx cap sync android
cd android
./gradlew testDebugUnitTest assembleDebug bundleRelease
```

Use gradlew.bat on Windows. CI tests the production web build with Chrome. The store-previews artifact contains screenshots generated with fictional data. Review them against the release app on a phone.

## Try the Android beta

1. Open the [Android builds](https://github.com/preet-prajapati/attendwise/actions/workflows/android.yml). Choose a successful run for the revision you want.
2. Sign in to GitHub and download **android-build**. Extract the archive and locate app-debug.apk. The default AAB is unsigned.
3. Export JSON before changing installations or signing keys. The new debug ID ends in .debug, while older builds used the production ID. Debug certificates can change between runners. Never uninstall your only copy of the data.
4. Use Profile → Data to import JSON. Switch to the restored profile and verify totals and subjects. Android and browser storage are independent.

## Sign the Play bundle

- Confirm the permanent package ID com.preetprajapati.attendwise and brand availability. Increase versionCode for every upload. Keep Android versionName and the npm package version aligned.
- Use Play App Signing with a separately backed up private upload key. Never use the public debug keystore for release. Restrict repository write access and review the signing workflow before enabling secrets.
- Configure GitHub Actions secrets ANDROID_UPLOAD_STORE_BASE64, ANDROID_STORE_PASSWORD, ANDROID_UPLOAD_ALIAS and ANDROID_KEY_PASSWORD through repository settings. Never commit them or send them in chat.
- Run Android → Run workflow → main → Sign Play bundle. Check the signature step and verify the AAB certificate against the expected upload key. This does not submit to Google Play.
- Alternatively set ATTENDWISE_UPLOAD_STORE to the local absolute keystore path and supply ATTENDWISE_STORE_PASSWORD, ATTENDWISE_UPLOAD_ALIAS and ATTENDWISE_KEY_PASSWORD in a private environment before running bundleRelease.
- [Android signing documentation](https://developer.android.com/studio/publish/app-signing)

## Optional encrypted backups and class channels

1. Use a dedicated Supabase project with public registration disabled. Apply supabase/migrations/202612290001_private_sync.sql once. Configure email OTP and invite beta accounts.
2. Set Actions variables SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to the public project URL and publishable key. Local builds use VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. Keep admin credentials out of frontend builds.
3. Test isolation with two accounts. Verify each can read only its own encrypted backup. A public invitation should return only its class schedule. Verify update and unpublish. Configure rate limits and private support for account deletion before opening registration.
4. Each account holds one snapshot and one published class. Automatic backup runs during the enabled session. A revision conflict stops upload. Restore on another device creates a new profile. There is no simultaneous record-level merge. A lost passphrase cannot be recovered.
5. Offline QR links contain readable schedules. Anyone with the link can read labels. Classmates must open a new snapshot or reopen a published code and confirm each update.

Create an encrypted backup on device A. Restore it on B and switch to that profile. Connect both to the same account, enter the passphrase and start attendance sync on both. Initial pairing unions missing marks, including prior deletions. Subsequent conflicting edits and single-device deletions pause sync. Full auto-backup and mark sync are separate modes. For timetable changes use a fresh full backup and restore. Keep both apps open during sync.

## Private deployments

Use an HTTPS Supabase gateway origin without a path and a public publishable key or legacy anon JWT. Apply the migration and configure email OTP as above. For forks, set CLASS_SITE to the public HTTPS web app URL including its base path. This keeps shared links on the correct site. Set VITE_CLASS_SITE for local builds. Copy .env.example to .env.local and restart Vite after changes. Never add admin or service-role keys. The standard Android and CI workflows use repository variables. The public beta workflow intentionally leaves cloud services unset.

## Launch review

- Test clean install and upgrade on low-memory and recent Android devices. Inspect system bars, large text, dark mode, denied permissions and Android back navigation.
- Check notification actions while locked, after reboot, after schedule changes and offline. The app schedules the next 14 days when opened. Battery controls may delay reminders. Verify the home widget, file sharing and backup restore.
- Test real redacted PDFs, spreadsheets, screenshots and camera images. Verify the counting method with college policy. Use official integrations only if a college supplies authorized access.
- Review [store copy](PLAY_STORE.md), [privacy disclosures](https://preet-prajapati.github.io/attendwise/privacy.html), contact details, Data Safety, content rating, target audience, advertising and app access for the actual release build.
- Run the closed beta, record tester feedback and fixes, then apply for production access. Use a staged rollout. No workflow automatically publishes a Play listing.

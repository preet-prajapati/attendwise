# AttendWise 2.0 beta release guide

The default build works offline after installation. No payment or backend configuration is required. Connected services are opt-in. Planning features remain open in builds without billing.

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

## Optional Play subscriptions

1. Configure the payments profile and create subscription product attendwise_pro and auto-renewing base plans monthly (P1M) and annual (P1Y) in Play Console. Use a single recurring price per plan. Price comes from Play. Test each plan independently. No live price or trial is configured by the code.
2. Enable the Android Publisher API and grant a dedicated service account the minimum required permissions for purchase verification and acknowledgement for this app. Store the account JSON only as the GOOGLE_PLAY_SERVICE_ACCOUNT secret on the server.
3. Review and deploy supabase/functions/play-verify. It accepts Play tokens without a Supabase login, so configure this function for requests without a Supabase JWT. Limit request rates, never log purchase tokens and test rejection of invalid tokens.
4. Set the Actions variable PLAY_VERIFY_URL to the HTTPS Supabase project endpoint ending in /functions/v1/play-verify for a test Android build. The app caches entitlement up to 24 hours. Without this variable the beta stays unlocked.
5. Use Play license testers with a signed internal build. Verify purchase, pending payment, renewal, cancellation, expired access, grace, refunds, offline use and restore on another device. Enforce paid cloud features server-side before selling hosted services. Test server lifecycle notifications before production.
6. [Play billing guide](https://developer.android.com/google/play/billing/integrate)

## Launch review

- Test clean install and upgrade on low-memory and recent Android devices. Inspect system bars, large text, dark mode, denied permissions and Android back navigation.
- Check notification actions while locked, after reboot, after schedule changes and offline. The app schedules the next 14 days when opened. Battery controls may delay reminders. Verify the home widget, file sharing and backup restore.
- Test real redacted PDFs, spreadsheets, screenshots and camera images. Verify the counting method with college policy. Use official integrations only if a college supplies authorized access.
- Review [store copy](PLAY_STORE.md), [privacy disclosures](https://preet-prajapati.github.io/attendwise/privacy.html), contact details, Data Safety, content rating, target audience, advertising and app access for the actual release build.
- Run the closed beta, record tester feedback and fixes, then apply for production access. Use a staged rollout. No workflow automatically publishes a Play listing.

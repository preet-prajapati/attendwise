# AttendWise 2.3 Beta

[![Download AttendWise 2.3 Beta APK for Android](https://img.shields.io/badge/Download_APK-2.3_Beta_1-146C43?style=for-the-badge&logo=android&logoColor=white)](https://github.com/preet-prajapati/attendwise/releases/download/v2.3.0-beta.1/AttendWise-2.3.0-beta.1.apk)

[Direct APK download](https://github.com/preet-prajapati/attendwise/releases/download/v2.3.0-beta.1/AttendWise-2.3.0-beta.1.apk) · [Release notes and SHA-256 checksum](https://github.com/preet-prajapati/attendwise/releases/tag/v2.3.0-beta.1)

No GitHub account required. This is a debug-signed Android beta. Export your attendance data before uninstalling an older build.

[Open the web app](https://preet-prajapati.github.io/attendwise/) · [Android builds](https://github.com/preet-prajapati/attendwise/actions/workflows/android.yml) · [Release guide](docs/MAINTAINING.md) · [Privacy](https://preet-prajapati.github.io/attendwise/privacy.html)

An offline-first student attendance planner for Android and the web. No account or AI key is needed for core tracking.

<p>
  <img src="docs/previews/welcome.jpg" width="30%" alt="Set a target on the 3D calendar">
  <img src="docs/previews/home.jpg" width="30%" alt="Swipe the week and mark today's classes">
  <img src="docs/previews/schedule.jpg" width="30%" alt="Review the timetable or import classes">
</p>

These phone previews use a fictional timetable.

## Import a timetable image

Choose **Schedule → Scan photo / PDF → Gallery or PDF**. Use a straight, tightly cropped screenshot of a printed table with visible borders, English weekdays down the left and time ranges across the top. Leave the day and time headings in the crop. The scanner reads the grid on your device, combines merged periods and skips narrow breaks. It can also read printed lists of classes and text PDFs.

Tap a row to fix the day, time, name or room. Shared heading corrections update the matching cells across the table. Turn that option off to adjust just one slot. Review the number of classes, weekly hours and effective date before importing. Cropped borders, blurry photos, unusual layouts and short subject codes can cause mistakes. Use CSV / Excel if the layout cannot be read.

The Android build bundles Tesseract and English recognition data. For offline use in a browser, let the web app install its cached files while online first. The separate Advanced AI option still requires provider credentials.

## Daily planning

Open the briefing beside your greeting to catch up on unmarked classes from the last seven days. Review targets and recovery dates for active subjects. Use **Insights → Plan leave → Find the best dates** to compare breaks of 1–31 days. This uses recorded exams, class durations and subject thresholds. Check scheduled closures and missing timetable entries before making plans.

Try these on-device commands in **Ask**.

- “Mark all completed classes present except DBMS.”
- “Mark Math absent.”
- “Best dates for a 4-day trip next month?”
- “Aaj ka schedule”
- “3 din ki chhutti kab lu?”

Marking requires confirmation. Check the proposed classes before accepting. Exceptions remain unmarked. Use Undo before closing the review. The assistant only proposes finished classes for today and skips existing marks and drafts.

## Try the 3D calendar

Drag the calendar to turn it or tap to spin it back to the front. On a keyboard, use the arrow keys and Enter. Pause stops the idle movement across visits. The calendar follows your device’s reduced motion preference and falls back to a CSS version when WebGL 2 is unavailable.

Choose a date on Home to see its classes. With a timetable in place, open **What if?** to test attending or missing the next 1–12 classes in one subject. The preview uses confirmed marks, imported totals, scheduled durations and subject rules. It leaves your attendance untouched.

## First semester setup

1. Choose your target and how your institution counts classes. Under Schedule, add weekly slots, review a photo or text PDF, import a CSV or first-sheet XLSX, or join a class link.
2. For mid-semester setup, choose **Import college attendance**. Review counts in the form `DBMS 18/25` and select the last date already included. A snapshot supersedes earlier marks without deleting them. Duration mode estimates past lecture lengths using the subject default.
3. Open Home to mark completed classes or undo your last quick action. Use Attendance for partial marks, substitutions, extra classes, holidays and approved exclusions.
4. Set the last teaching day under Profile → Rules. Use Insights → Plan leave to compare leave dates and see each subject’s recovery schedule. Pending classes do not count. Estimates depend on your rules and cannot establish official eligibility.
5. Export JSON before changing devices or builds. Restore creates another profile. Class links contain schedules and room labels. Review those labels before sharing.

## Development

Use Node 22 and npm.

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium
npx playwright test
```

The web app uses React, TypeScript, Dexie and Vite. The native project uses Capacitor 8 and targets Android API 36. Get the debug APK and unsigned AAB from the android-build artifact in GitHub Actions. The web workflow checks types, tests the production build in Chrome and publishes passing builds to GitHub Pages.

## Optional integrations

The standard beta unlocks planning and themes for testing. Play Billing, encrypted Supabase backups and hosted class updates require separate configuration. Browser and Android storage are independent. QR snapshots work without a backend. The optional AI providers may transmit images or attendance facts to the configured service. See [setup and launch checks](docs/MAINTAINING.md) and [the listing draft](docs/PLAY_STORE.md).

## License

[MIT](LICENSE)

## 2.2 beta 1

- Home → Customize dashboard saves card visibility and order per profile on this device. The forecast and agenda stay pinned.
- Home and Insights → Activity show ten weeks of selectable days and six achievement medals. Full means all recorded classes were present. Mixed includes partial attendance. Unmarked classes, cancellations and opening balances are excluded.
- Schedule → select the grip beside a weekly class. Drag the class onto a weekday or select one, adjust the start and confirm. Moves preserve the duration and start next week or later. Check holidays and date-specific exceptions separately.
- Profile → App offers AMOLED and extra colorways through the existing premium setting. The 3D calendar flips pages when its values change and respects reduced motion.
- Before release, test on Android hardware with touch, large fonts, reduced motion, offline scanning, app restarts and a backup from the previous beta.

## 2.3 beta 1

- Insights → Outlook estimates four weeks per subject from the last 42 days of dated marks. Select individual classes to simulate missing them. This uses the subject's attendance units and class durations. Check official college rules before planning leave.
- On Android, long-press the launcher and choose Widgets → AttendWise → Next class. Open the app to refresh the 14-day schedule. The launcher can delay updates. Times are printed alongside subject names.
- Schedule → Join or share class → Create link and QR → Save or share offline file. Open the exported text file under Join or share class and review the schedule before applying.
- With [Supabase configured](docs/MAINTAINING.md), create an encrypted backup on device A. Restore it on B and switch to that profile. Connect both to the same account, enter the passphrase and start attendance sync on both. Initial pairing unions missing marks, including prior deletions. Subsequent conflicting edits and single-device deletions pause sync. Full auto-backup and mark sync are separate modes. For timetable changes use a fresh full backup and restore. Keep both apps open during sync.
- Android Pro supports monthly and annual prices from Google Play. The unconfigured beta stays free. Follow the [setup and license testing steps](docs/MAINTAINING.md) before any paid rollout.

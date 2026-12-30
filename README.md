# AttendWise 3.0 · Final Community Edition

[![Tests and web build](https://github.com/preet-prajapati/attendwise/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/preet-prajapati/attendwise/actions/workflows/ci.yml)
[![Android build](https://github.com/preet-prajapati/attendwise/actions/workflows/android.yml/badge.svg?branch=main)](https://github.com/preet-prajapati/attendwise/actions/workflows/android.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-5145CD)](LICENSE)

Track attendance, see which classes matter most for recovery, and plan time off around your timetable. Available on Android and the web. **No ads, subscriptions or required accounts.**

[![Download AttendWise 3.0 APK](https://img.shields.io/badge/Download_APK-3.0_Final-146C43?style=for-the-badge&logo=android&logoColor=white)](https://github.com/preet-prajapati/attendwise/releases/download/v3.0.0/AttendWise-3.0.0.apk)
[![Open web app](https://img.shields.io/badge/Open_web_app-4146E3?style=for-the-badge)](https://preet-prajapati.github.io/attendwise/)

[Release notes and checksums](https://github.com/preet-prajapati/attendwise/releases/tag/v3.0.0) · [Roadmap](ROADMAP.md) · [Contribute](CONTRIBUTING.md) · [Privacy](https://preet-prajapati.github.io/attendwise/privacy.html)

<p>
  <img src="docs/previews/welcome.jpg" width="30%" alt="Set a target on the 3D calendar">
  <img src="docs/previews/home.jpg" width="30%" alt="Swipe the week and mark today's classes">
  <img src="docs/previews/schedule.jpg" width="30%" alt="Review the timetable or import classes">
</p>

These phone previews use a fictional timetable.


## Install

**Android** — [Download the APK directly](https://github.com/preet-prajapati/attendwise/releases/download/v3.0.0/AttendWise-3.0.0.apk) and open it on your phone. No GitHub login or ZIP extraction is needed. If prompted, allow installation from the app you used to download it. You can turn that permission off again afterward.

**Upgrading** — This community APK is debug-signed. Before uninstalling any previous build, use **Profile → Data → Backup JSON** and verify the file is saved outside the app. If Android rejects the update because the signing key changed, restore the backup into the new installation and switch to the restored profile.

**Web** — [Open AttendWise](https://preet-prajapati.github.io/attendwise/) in your browser. Load the app online once to cache offline assets. Browser and Android data are separate. Use a JSON backup to move between them.

## What's in the final edition

- **Week in 3D** — compare the minutes scheduled and attended for each day. Rotate the bars with the slider or arrow keys, select a day, then open the attendance editor. Use Customize dashboard to move or hide the chart.
- **Timetable templates** — open Schedule → CSV / Excel. Pick an editable example, choose your division and review the preview. Shared lectures stay included. For parallel labs, use labels such as `A1: Physics Lab` and `A2: Computing Lab`. The image scanner can separate these when the labels are legible. Verify every detected batch and correct time headings before importing.
- **College rules** — Profile → Rules has illustrative hour, period and session presets. Edit the values to match your official policy before saving.
- **Languages** — Profile → App → Language changes navigation and daily attendance controls to English, Hindi or Gujarati. Advanced tools and explanations are in English.
- **Motion and access** — spin the calendar, pause its animation or use system reduced motion. Use Tab to move through a dialog and Escape to close it.

3.0 is the final planned community version. The source and previous releases remain available. Physical-device and TalkBack testing are outstanding. See [project milestones](ROADMAP.md) for scope and limitations.

## Offline intelligence

Choose **Insights → Outlook** to compare recent attendance patterns, identify essential classes and test a four-week target. The app shows how pending marks, partial credit and calendar changes affect the forecast. It needs three recent dated marks and an upcoming class to show an estimate.

[How forecasts work and how we tested them](docs/OFFLINE_INTELLIGENCE.md)

## What you can do

| Task | Where to start |
| --- | --- |
| Read a printed timetable on your device | Schedule → Scan photo / PDF |
| Share a timetable without sharing attendance | Schedule → Join or share class |
| Move recurring classes from next week | Schedule → grip beside the class |
| Simulate missed classes and find a recovery date | Insights → Outlook |
| Compare breaks of up to 31 days | Insights → Plan leave |
| Explore daily marks and achievements | Insights → Activity |
| Reorder dashboard cards or hide them | Home → Customize dashboard |
| Choose a free theme or AMOLED mode | Profile → App |

## First semester setup

1. Choose your target and how your institution counts classes. Under Schedule, add weekly slots, review a photo or text PDF, import a CSV or first-sheet XLSX, or join a class link.
2. For mid-semester setup, choose **Import college attendance**. Review counts in the form `DBMS 18/25` and select the last date already included. A snapshot supersedes earlier marks without deleting them. Duration mode estimates past lecture lengths using the subject default.
3. Open Home to mark completed classes or undo your last quick action. Use Attendance for partial marks, substitutions, extra classes, holidays and approved exclusions.
4. Set the last teaching day under Profile → Rules. Use Insights → Plan leave to compare leave dates and see each subject’s recovery schedule. Pending classes do not count. Estimates depend on your rules and cannot establish official eligibility.
5. Export JSON before changing devices or builds. Restore creates another profile. Class links contain schedules and room labels. Review those labels before sharing.


<details>
<summary><strong>Scanning tips, offline commands and 3D calendar controls</strong></summary>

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


</details>

## Run locally

Install Git, Node 22 and npm. No credentials are required.

```sh
git clone https://github.com/preet-prajapati/attendwise.git
cd attendwise
npm ci
npm run dev
```

Open the local address Vite prints. Run `npm test` and `npm run build` to check your changes. See [contributor setup](CONTRIBUTING.md) for browser tests and [the release guide](docs/MAINTAINING.md) for Android builds.

## Optional services

The public APK works locally. File and QR sharing need no hosted database. For encrypted backup, paired attendance sync and hosted class updates, deploy your own [Supabase integration](docs/MAINTAINING.md#private-deployments). Both devices must be connected with the same timetable. Review the [sync instructions](docs/MAINTAINING.md#optional-encrypted-backups-and-class-channels) before merging records.

The built-in assistant and timetable scanner work offline. Advanced AI providers may receive images or attendance facts when you choose to use them. Supply your own provider credentials and review the [privacy notice](https://preet-prajapati.github.io/attendwise/privacy.html).

## Community

[Report a bug or suggest a feature](https://github.com/preet-prajapati/attendwise/issues/new/choose) · [Code of conduct](CODE_OF_CONDUCT.md) · [Report a vulnerability privately](SECURITY.md) · [Changelog](CHANGELOG.md)

AttendWise is distributed under the [MIT license](LICENSE).

# AttendWise release status

## Implemented in the 2.0 beta

- Transactional imports, backup restoration, cancellation and recovery corrections
- Mobile navigation, day marking with Undo, semester planning and shared class schedules
- Android API 36 builds, scheduled actions, home widget and native export
- Optional encrypted backup and published class channels, Play billing and server verification code
- Automated builds, browser testing and store screenshot drafts

## Before production

Follow the [release guide](docs/MAINTAINING.md) and [beta script](docs/PLAY_STORE.md). Validate physical-device behavior, provision connected services where needed, verify signed Play purchases and finish privacy and store declarations. Collect real tester feedback before release.

## Later work

- Authorized institutional integrations
- Concurrent record-level synchronization beyond encrypted snapshots
- More languages and further accessibility testing
- More campus timetable templates and batch detection

Core attendance tracking stays usable offline without sign-in, advertising or analytics SDKs.

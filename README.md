# Notes & Tasks

An offline-first Android app for **notes, checklists and tasks with reminders**, built with React Native and Firebase (free Spark plan).
Original Material 3 design. Everything works without a connection and syncs with your own Firebase account when online.

## Features
* Rich-text notes (or plain text), pin, archive, colours, tags, share, list or grid view
* Checklists with progress; tasks with priority, subtasks, due date and time, recurrence, calendar
* Reminders that fire with the app closed, with **Mark done** and **Snooze** buttons
* Folders and categories, instant local search, one Trash with automatic cleanup
* Offline-first SQLite storage with background sync and conflict copies
* Light / dark theme, landscape, large-font friendly

Not included: attachments, drawing, voice notes, widgets, app lock (see `docs/FEATURE_COMPARISON.md`).

## Quick start
```powershell
npm install --legacy-peer-deps
# put android/app/google-services.json in place (docs/FIREBASE_CONFIGURATION.md)
npm start                                   # terminal 1: Metro
adb reverse tcp:8081 tcp:8081               # terminal 2
cd android ; .\gradlew.bat :app:installDebug
```
Release APK: `cd android ; .\gradlew.bat :app:assembleRelease` (details and signing in `docs/INSTALLATION_GUIDE.md`).

## Tests
`npm test` (139 unit tests) - `npm run test:rules` (30 Firestore rules tests) - `npx tsc --noEmit`

## Documentation (`docs/`)
| Document | What it is |
|---|---|
| `PROJECT_OVERVIEW.md` | what the app does, technology, layout |
| `SYSTEM_ARCHITECTURE.md` | how the pieces fit together |
| `OFFLINE_SYNC_ARCHITECTURE.md` | the SQLite store, outbox, merge and retry in detail |
| `FIRESTORE_DATABASE_DESIGN.md` | collections, fields, rules, indexes |
| `FIREBASE_CONFIGURATION.md` | console steps and CLI commands |
| `FIREBASE_FREE_TIER_GUIDE.md` | quotas, how much the app uses, protections |
| `UI_UX_DESIGN.md` | design system, layout rules, accessibility |
| `INSTALLATION_GUIDE.md` | install, run, build, sign |
| `TEST_CASES.md` | test matrix, defects found, what is **not** tested |
| `ANDROID_DEVICE_TEST_REPORT.md` | step-by-step results of every emulator run |
| `FEATURE_COMPARISON.md` | feature by feature: built / tested / missing |
| `FINAL_COMPLETION_TABLE.md` | the final status of every milestone and requirement |
| `DEVELOPMENT_PROGRESS.md` | milestone history and decisions |

## Honest status
Built and tested on an **Android 15 emulator** (Pixel 8). No physical phone, no second device and no Android 12-or-older device has been used, and
battery-manager behaviour of real phones is untested. The limits are listed in `docs/TEST_CASES.md` and `docs/FINAL_COMPLETION_TABLE.md`.

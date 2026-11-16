# Final completion table

Status of every milestone and requirement, with the evidence and the honest limits.
"Emulator" = Android 15 / Pixel 8 emulator against the live Firebase project (Spark plan). **No physical phone was used.**
Counts at the end of M14: **139 unit tests, 30 Firestore rules tests, type check clean.**

## Milestones
| # | Milestone | Implemented | Tested | Evidence | Limits |
|---|---|---|---|---|---|
| M1 | Project inspection, Firebase config | Yes | Yes | package `com.pranay.notestasks`, project `to-do-reactnative-project`, free plan | `google-services.json` is local only (git-ignored) |
| M2 | React Native Firebase integration | Yes | Yes (emulator) | register, login, write, server read | - |
| M3 | Authentication | Yes | Yes (emulator) | splash, onboarding, login, register, reset, profile, theme, session; validation cases in M13 | reset e-mail delivery not exercised (nothing was sent) |
| M4 | Firestore layer, rules, indexes | Yes | Yes | 30 rules tests, 25 indexes deployed, 14-step on-device self-test | - |
| M5 | Notes + rich text | Yes | Yes (emulator) | `ANDROID_DEVICE_TEST_REPORT.md` M5 | no tables / inline images |
| M6 | Checklists | Yes | Yes (emulator) | report M6, unit tests | reorder uses up/down buttons, not drag and drop |
| M7 | Tasks, recurrence, calendar | Yes | Yes (emulator) | report M7, unit tests | recurring completion offline covered by the simulated two-device tests, not by hand |
| M8 | Folders, categories, search | Yes | Yes (emulator) | report M8, unit tests, rules tests | - |
| M9 | Archive and trash | Yes | Yes (emulator) | report M9 | automatic cleanup observed through the self-test, not over days |
| M10 | Offline SQLite + sync | Yes | Yes (emulator + simulated devices) | report M10, 24 sync-engine tests | **two real devices never tested** |
| M11 | Reminders / notifications | Yes | Yes (emulator, Android 15) | report M11 | Android 12 or older, battery managers, exact-alarm setting off: not tested |
| M12 | UI refinement | Yes | Yes (emulator) | report M12 | tablets, TalkBack not tested |
| M13 | Emulator testing | Yes | - | report M13, `TEST_CASES.md`; two data-integrity races found and fixed | emulator only |
| M14 | Regression + release APK | Yes | Yes (emulator, release build) | report M14 | signed with the **debug key** until you add your own keystore; not published anywhere |

## Requirements
| Requirement | Status |
|---|---|
| React Native (CLI) + TypeScript | Done (RN 0.88, new architecture, Hermes) |
| Firebase Auth + Firestore + rules, free Spark plan, billing off | Done; no billing enabled; Storage / Functions not used |
| Offline-first SQLite with sync | Done and tested; offline cold start verified on the release build |
| Notes, rich text, checklists, tasks, recurrence, calendar | Done |
| Reminders / local notifications | Done (tasks only) |
| Folders, categories, search, archive, trash | Done |
| Material 3 UI, light / dark, landscape, large fonts | Done |
| Original design, no OnePlus assets | Done |
| Documentation set | Done (README + 14 documents in `docs/`) |
| Honest tested-vs-untested reporting | `TEST_CASES.md` ("Not tested") and the "Not tested" part of every report section |
| Release APK | Built: `dist/NotesTasks-release.apk` (90 MB universal, 4 CPU architectures), debug-signed, no keystore of your own yet |
| Attachments, drawing, voice, widgets, app lock | **Not implemented** (out of scope; see `FEATURE_COMPARISON.md`) |

## Defects found and fixed during testing (summary; full table in `TEST_CASES.md`)
Updates refused by the rules (`createdAt` precision); crash restoring the activity after the process was killed; selected chips indistinguishable; landscape keyboard covering the editor; truncated labels at large fonts; app restarting on font-size change; onboarding promising attachments; **deleted notes coming back from the server (in-flight upload race)**; trashed ghosts from a pull racing a delete.

## What still needs a human
1. **Signing key:** create your own keystore if you want to publish or update installs safely (`INSTALLATION_GUIDE.md`, "Signing a real release").
2. **A real phone:** install the APK, use it for a day, and check *Firestore > Usage* once. Try two phones signed in to the same account (never tested).
3. **Reminders on your phone:** check that your phone's battery saver does not stop alarms for this app; allow "alarms and reminders" if Android asks.
4. **Test data:** the test account contains leftover records from testing ("M13 ...", "Reminder test ...", "Offline note one", ...) and test users in Authentication; delete them when convenient.
5. **Play Store (only if ever published):** the exact-alarm permission needs a policy justification, and a privacy policy is required.

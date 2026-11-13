# Android Device Test Report

**Target:** Android Emulator (NOT a physical device). Pixel 8 AVD `Pixel8_API35`, Android 15, API 35, 1080x2400, x86_64,
software rendering (`-gpu swiftshader_indirect`) with explicit DNS. No physical device has been tested.

Build: debug APK installed with `gradlew installDebug`, JS served by Metro.

## M3 - Authentication (run 2026-11-13, emulator)

| # | Test | Result |
|---|---|---|
| 1 | App launches; onboarding renders | Pass |
| 2 | Skip onboarding -> Login | Pass |
| 3 | Register form validation (empty fields) | Pass |
| 4 | Register new user (Firebase Auth + profile doc) -> Home "Welcome, <name>" | Pass |
| 5 | Session persists after force-stop + relaunch | Pass |
| 6 | Profile: edit display name, save ("Profile updated"), persists after restart | Pass |
| 7 | Theme: Dark applies and persists after restart | Pass |
| 8 | Logout -> Login screen (in-session) | Pass |
| 9 | Logout after cold start -> Login screen | Pass (after fix; previously landed on Onboarding) |
| 10 | Login validation (empty) | Pass |
| 11 | Login with wrong password -> "Incorrect email or password." | Pass |
| 12 | Login with correct password -> Home with stored display name | Pass |
| 13 | Password reset: empty / invalid / valid email -> confirmation text | Pass (UI + Firebase call accepted; email delivery NOT verified, test address is example.com) |
| 14 | Keyboard does not cover submit button on Register | Pass |

## Not yet tested
Light and System theme modes, landscape orientation, offline behaviour, notifications, and everything in M4+ (notes, tasks,
checklists, folders, search, archive/trash, sync, reminders).

## Known issues / notes
- Emulator needed software rendering and explicit DNS on this machine; hardware GPU produced a black display.
- Test users `smoketest+...@example.com` and `m3test...@example.com` remain in Firebase Authentication and can be deleted in the console.
- A LogBox warning toast ("Open debugger to view warnings") appears in dev builds; contents not yet reviewed.
- Screenshots were captured during the run but are not yet stored in the repo.

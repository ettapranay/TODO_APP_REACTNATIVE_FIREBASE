# Test cases and results

How to read this: **Unit** = Jest (`npm test`, 139 tests in 14 suites), **Rules** = Firestore security-rules tests against the emulator
(`tests/rules.test.js`, 30 tests), **Device** = run by hand on the Pixel 8 / Android 15 emulator against the live Firestore project; the detailed
step-by-step results of every device run are in `ANDROID_DEVICE_TEST_REPORT.md` (section named in the last column).
"Not tested" means exactly that; see the end of this file for the full list of what has not been verified.

## Automated suites
| Suite | Tests | Covers |
|---|---|---|
| `richText.test.ts` | rich-text helpers | TipTap JSON, plain-text conversion, snippets |
| `checklist.test.ts` | checklist logic | progress, ordering, convert to task |
| `recurrence.test.ts` | recurrence | next occurrence, deterministic next id, completion plan |
| `taskForm.test.ts`, `taskViews.test.ts` | task form and views | validation, date-only convention, Today / Upcoming / Overdue |
| `search.test.ts` | search engine | ranking, accents, tags, folders, filters |
| `trash.test.ts` | trash logic | retention, days left, sorting |
| `reminderPresets.test.ts`, `reminderPlan.test.ts` | reminders | presets, which tasks get an alarm, diff of scheduled vs wanted, snooze |
| `syncMerge.test.ts` | merge | field-level three-way merge, tags, conflict copies |
| `localRepos.test.ts` | local repositories | CRUD, optimistic concurrency, trash rules, task completion |
| `syncEngine.test.ts` | sync engine (two simulated devices) | offline create / edit, coalescing, conflicts, lost acknowledgement, retry / give-up, hard-delete ordering, recurring double completion, in-flight-delete race, pending-delete tombstone |
| `firestorePayload.test.ts` | upload payload | never send `createdAt` on update, createdAt on create |
| `layout.test.ts` | responsive layout | columns by width, row chunking |
| Rules (30) | security rules | owner-only, exact keys, `updatedAt == request.time`, version + 1, createdAt immutable, hard delete only from the trash, folder-detach batches |

## Device test matrix
| Area | Cases | Result | Report section |
|---|---|---|---|
| Authentication | register, sign in, wrong password, reset screen, validation, logout / login, session persistence | Pass | M3, M13 |
| Auth validation incl. landscape and 1.5x font | empty submit, malformed email, wrong password, weak / mismatched password, Forgot-password validation | Pass | M13 |
| First run (data cleared) | onboarding (3 slides), sign in, first sync into an empty database (16 notes, 17 tasks, 2 checklists, 2 folders) | Pass | M13 |
| Firestore layer | create / update / stale-update rejection / queries / trash / purge via the in-app self-test (14 steps) | Pass | M4, M10 |
| Notes + rich text | create, autosave, rich formatting, pin, archive, colour, tags, duplicate, share, plain-text mode, restore from trash | Pass | M5 |
| Checklists | items, progress, reorder, move completed, convert to task | Pass | M6 |
| Tasks | create / edit / complete, priorities, subtasks, due date + time, recurrence, calendar | Pass | M7 |
| Folders / categories / search | create, rename, safe delete, move items, search filters | Pass | M8 |
| Trash / archive | unified trash, restore, delete forever, retention, automatic cleanup, archived search | Pass | M9 |
| Offline + sync | offline create and edit, reconnect upload, staged two-device conflict, restart persistence | Pass | M10 |
| Offline create of a task, checklist and folder through the UI | queued in the outbox, uploaded on reconnect, still present after a full resync (proves they reached the server) | Pass | M13 |
| Kill resilience | note created offline, app force-stopped, restarted: note and pending upload still there, uploaded after reconnect | Pass | M13 |
| Rotation / background while editing | text kept through landscape, portrait and background / foreground; saved and synced | Pass | M13 |
| Scale | 300 notes created locally (~62 ms each), 337 documents loaded in 83 ms, search 52 ms, first page 82 ms, 300 uploads and 300 permanent deletions drained without retries, server consistent afterwards | Pass after fix | M13 |
| Reminders | permission, delivery with the app killed, Mark done, Snooze, tap-to-open from a killed app, cancel on completion, reboot restore, sign-out clears | Pass | M11 |
| Light theme, landscape, 1.5x font, grid, chips | see report | Pass | M12 |
| **Release build** (Metro stopped) | cold start in airplane mode (0.9 s) showing local data, offline note creation, pending icon, reconnect sync (2 waiting to 0), notification permission + test notification, Developer section hidden | Pass | M14 |

## Defects found by testing (all fixed)
| # | Defect | Found by | Regression test |
|---|---|---|---|
| 1 | Updates rejected by the rules (`createdAt` sent back with millisecond precision) | Device (M10) | `firestorePayload.test.ts` |
| 2 | Crash restoring the activity after Android killed the process | Device (M11) | none possible in Jest (native); verified on device |
| 3 | Selected filter chip indistinguishable in the light theme | Device (M12) | visual |
| 4 | Landscape keyboard covered the editor | Device (M12) | visual |
| 5 | Truncated labels / overflow at large fonts | Device (M12, M13) | visual |
| 6 | System font-size change restarted the app and lost the open screen | Device (M13) | verified on device |
| 7 | Onboarding promised "attachments" (not a feature) | Review of the first-run screens (M13) | text |
| 8 | **A note created and permanently deleted while its upload was in flight came back from the server as a live note** (found by the 300-note stress test) | Device (M13) | `syncEngine.test.ts` ("creation is still being uploaded") |
| 9 | A pull arriving while a permanent delete was queued re-inserted the record as a trashed ghost | Device (M13) | `syncEngine.test.ts` ("pending permanent delete") |

## Not tested (as of M13)
* Two real devices at the same time; real phones in general (only the emulator); Android 12 or older; tablets.
* Battery managers / Doze over long periods; a reminder time that passes while the phone is off; the "alarms and reminders" system setting turned off; more than 60 pending reminders.
* TalkBack; font scale above 1.5; display-size changes; Google Play policy review of the exact-alarm permission.
* The tests do not cover very slow or lossy networks, or a Firestore outage lasting hours.
* Release build: minification is off (template default) so a minified build is untested; signing with a real key is untested (the APK is debug-signed); long-term performance and memory of the release build.
* Checklist editor, Organize and Search screens in landscape / large font; dark-theme grid and some dark-theme chips.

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

## M4 - Firestore layer (run 2026-11-13, emulator, live Firestore project)

Dev-only "Run Firestore self-test" button (Profile screen, `__DEV__` only) runs the real repositories as the signed-in user:

| Step | Result |
|---|---|
| create note (version 1, tags normalised) | Pass |
| update note (version 1 -> 2) | Pass |
| stale update rejected as ConflictError | Pass |
| active + pinned queries (composite indexes) | Pass |
| soft delete -> trash list | Pass |
| restore note | Pass |
| create folder, move note, folder query | Pass |
| create + complete task (recurrence, subtasks), completed query | Pass |
| due-range / overdue / open task queries | Pass |
| preferences save/load | Pass |
| hard delete of a live note is blocked | Pass (after fix: native SDK did not throw, `hardDelete` now verifies against the server) |
| cleanup of all test data | Pass |

Note: the first run failed the query steps with `failed-precondition` while the newly deployed composite indexes were building (a few minutes); they passed afterwards.

## M5 - Notes and rich-text editor (run 2026-11-13/14, emulator, live Firestore; dark theme)

| # | Test | Result |
|---|---|---|
| 1 | Create a note (title + rich body), autosave ("Saved"), note appears in list with snippet | Pass |
| 2 | Opening a new note and leaving without typing creates NO record | Pass |
| 3 | Formatting: bold, centered, font size 24, text color red on selected text | Pass |
| 4 | Formatting persists after leaving, force-stopping the app and reopening (bold, red, 24px, centered) | Pass |
| 5 | Heading 1, underline, highlight, bullet list, numbered list; persisted after full restart | Pass (highlighted text made dark for contrast after testing) |
| 6 | Select all (toolbar) | Pass |
| 7 | Pin / unpin (Pinned section on list and dashboard) | Pass |
| 8 | Change note color (card + editor background) | Pass |
| 9 | Edit tags (normalised to lower case; chips on card) | Pass |
| 10 | Duplicate (new note "(copy)", unpinned, tags kept) | Pass |
| 11 | Sort menu (modified / created / A-Z) opens and applies | Pass for applying; ordering with several notes not examined |
| 12 | Move to trash + Undo snackbar | Pass |
| 13 | Trash view: Restore; Delete forever with confirmation dialog | Pass |
| 14 | Archive, Archive view, Unarchive | Pass |
| 15 | Convert to plain text (warning dialog), edit plain text, persists | Pass |
| 16 | Share -> Android share sheet shows title + body | Pass (sheet opened; no target app used) |
| 17 | Trash from editor menu (confirm) | Pass |
| 18 | Keyboard: toolbar/editor stay above the on-screen keyboard | Pass after fix (Android 15 edge-to-edge does not resize the window) |

Bugs found and fixed during this run: formatting toolbar hidden behind the keyboard; toolbar inside the system gesture area (could not scroll);
orange focus outline and one-line-high editor area; unreadable highlighted text in dark mode; Zod/Babel and Kotlin build issues earlier.

### Not tested in M5
Light theme in the editor, landscape, pagination beyond one page (needs >30 notes), italic / strikethrough / H2 / H3 / undo / redo buttons individually,
copy/paste, conflict-copy path (needs two devices), default note color (no settings UI yet), image/attachment/drawing notes (not implemented), offline use.

## M6 - Checklists (run 2026-11-14, emulator, live Firestore; dark theme)

| # | Test | Result |
|---|---|---|
| 1 | Checklists screen empty state, create from empty state / FAB | Pass |
| 2 | Add items (Enter adds and keeps focus for the next item); title autosaves | Pass |
| 3 | Spec example: Milk, Rice, Eggs, Bread with Bread ticked shows "1/4 completed · 25%" + progress bar, struck-through item | Pass |
| 4 | Tick / untick an item; progress updates live | Pass |
| 5 | Reorder mode: move item up / down | Pass |
| 6 | Preference "Move completed to bottom" (per checklist, menu): completed items sink, each group keeps its order | Pass |
| 7 | Edit item text inline; delete item | Pass |
| 8 | Clear completed (confirmation dialog) | Pass |
| 9 | Check all / Uncheck all | Pass |
| 10 | List card: first 3 items, "+N more", progress text and bar; persists after full app restart | Pass |
| 11 | Duplicate (copy has all items unchecked) | Pass |
| 12 | Trash from list + Undo | Pass |
| 13 | Trash from editor menu (confirmation) | Pass |
| 14 | Opening a new checklist and leaving without typing creates nothing | Pass |
| 15 | Convert to task from list and from editor: success message; the write (task with subtasks) was accepted by the security rules | Pass for the write; task CONTENT not yet viewed (no Tasks screen until M7) |

Harness note: my first scripted run typed too fast and produced a junk checklist titled "SRice"; re-running at human speed passed. That was a test-script timing issue, not an app defect.

### Not tested in M6
Light theme and landscape; the global default toggle for "move completed" in Profile (added, not exercised); checklists with hundreds of items (limit 500 enforced in unit tests only);
conflict-copy path (needs two devices); a Trash screen for checklists (comes with M9, they are soft-deleted today); checklist-as-note-body (`noteId` is reserved, not used yet); offline use.

## M7 - Tasks (run 2026-11-14, emulator, live Firestore; dark theme)

| # | Test | Result |
|---|---|---|
| 1 | Tasks screen lists tasks converted from checklists in M6 (subtasks 1/4 with done state kept) | Pass (closes the M6 follow-up) |
| 2 | New task form: title, priority, due date (native date dialog), due time (native time dialog), reminder preset, repeat Daily, subtasks | Pass |
| 3 | Saved task card: due label, High flag, repeat icon, subtask count; grouped under "Later" | Pass |
| 4 | Complete a recurring daily task: toast "Done. Next: Tue, Nov 17, 9:00 AM"; exactly ONE pending occurrence, subtasks reset to 0/2, original appears in Completed | Pass |
| 5 | Triple rapid tap on the completion circle: only ONE further occurrence created (Nov 17 -> Nov 18); Completed holds exactly 2 | Pass |
| 6 | Views: Important (high/urgent), Upcoming, Today, Overdue, Completed, All grouped by Overdue / Today / Tomorrow / Later / No due date | Pass |
| 7 | Task details: fields, subtask toggle persisted (1/2), reminder shifted along with the repeat (Wed 8:00 for due 9:00) | Pass |
| 8 | Validation: empty title; start date after due date (inline messages); clear bad start date and save | Pass |
| 9 | Edit title and save; list and calendar show the new title | Pass |
| 10 | Date-only task due today is under Today and NOT Overdue; task due Nov 10 is Overdue (red) | Pass |
| 11 | Calendar: correct 7-column month grid (after fix), dot on days with tasks, selected day list, month prev/next, jump to today, + preset to the selected day | Pass |
| 12 | Complete a non-recurring task ("Task completed" + Undo) and Undo; works within the 6 s snackbar | Pass |
| 13 | Trash from details (confirmation) | Pass |

Bugs found and fixed during this run: calendar 7th column wrapped to a new row (percentage widths rounded up) and selected-day highlight was square;
date-only due dates would have counted as overdue from midnight (now stored as 23:59 and verified); two earlier test-script slips (rapid typing, 6 s Undo window) were harness issues, not app defects.

### Not tested in M7
Light theme and landscape; reminders actually firing (scheduling is M11, only the time is stored); folder / category assignment (M8); a Trash screen for tasks (M9);
"until" end dates and custom/weekly-with-weekdays repeat in the UI (the logic is unit-tested for these); pagination beyond one page; the conflict path with two devices; offline use.

## M8 - Folders, categories and search (run 2026-11-14, emulator, live Firestore; dark theme)

| # | Test | Result |
|---|---|---|
| 1 | Folders & categories screen: empty state, create folder with color, empty-name validation, create second folder, rename | Pass |
| 2 | Categories tab: empty state, create category | Pass |
| 3 | Move a note to a folder from the list long-press menu (toast "Moved to ...") | Pass |
| 4 | Move a note to a folder and a category from the editor menu; chips shown under the title and saved | Pass |
| 5 | Assign a task folder + category (task form rows); assign a checklist to a folder (editor menu) | Pass |
| 6 | Folder detail: Work Projects shows its note + task, Personal shows its note + checklist (sections with counts) | Pass |
| 7 | Search: search within a folder (from folder detail) -> 1 result; clear folder filter -> 5 results | Pass |
| 8 | Search filters: type (Tasks only -> 4 results), folder (any / none / a folder), tag chip, archived toggle (control present) | Pass (archived toggle not exercised with archived data) |
| 9 | Search snippets and "matched in title / content / items / tags / folder" labels; completed tasks flagged | Pass |
| 10 | Search suggestions while typing ("gro" -> "groceries"), empty results screen, tapping a result opens the item | Pass |
| 11 | Recent searches saved on submit, shown when the box is empty, "Clear history" removes them | Pass |
| 12 | SAFE FOLDER DELETE: confirmation explains items are kept; folder removed; the note and task that were inside still exist and no longer show the folder; a query on the folder name no longer matches them | Pass |
| 13 | Category delete (same policy): "2 items kept (now without a category)" | Pass |

### Not tested in M8
Light theme and landscape; the archived-notes search with real archived data; a folder with hundreds of items; the conflict path of the folder delete with two devices (covered by a rules test: a stale item makes the whole batch fail and nothing is detached);
the search cap (300 items per type) - only exercised in unit tests; offline use. A stray test note titled "Untitled" containing "1." exists in the test account from an earlier M5 test run.

## M9 - Archive and Trash for everything (run 2026-11-14, emulator, live Firestore; dark theme)

| # | Test | Result |
|---|---|---|
| 1 | One Trash screen lists notes, tasks, checklists, folders and categories (type icon, title, "Deleted <date> · N days left"); filter chips with counts | Pass |
| 2 | Restore a folder from Trash; it reappears in Folders | Pass |
| 3 | Delete forever (category) shows a confirmation ("cannot be undone"), then removes it | Pass |
| 4 | Filter to Checklists -> "Empty checklists?" confirmation -> only checklists deleted; the task and note stay | Pass |
| 5 | "Restore all": note and task return to Notes and Tasks | Pass |
| 6 | Empty state ("Trash is empty ... stay here for N days") | Pass |
| 7 | Retention setting in Profile (7 / 14 / 30 / 60 / 90 days): Trash text updates, setting persists after a restart | Pass |
| 8 | Automatic cleanup (dev self-test step): a note trashed "40 days ago" is purged, a note trashed now is kept ("purged 1") | Pass after fix (the first run failed: the query needed an index that did not exist; now uses the existing descending one) |
| 9 | Full 13-step Firestore self-test on the device | Pass |
| 10 | Archive a note: leaves All notes, listed in Archive, hidden from search by default, found with the "Archived" chip (labelled "archived") | Pass |
| 11 | Unarchive from the Archive view | Pass |

### Not tested in M9
Light theme and landscape; the automatic cleanup running by itself at app start (the same function was exercised through the self-test; the 12-hour throttle and the 5-second start-up delay were not observed over time);
very large trash (cap 300 items per type is shown, Empty trash deletes in batches of 400 - tested only with a few items); the two-device conflict on restore; offline use.

## M10 - Offline database and synchronisation (run 2026-11-16, Pixel 8 / Android 15 emulator, live Firestore; dark theme)

Build: debug APK with op-sqlite and netinfo. Offline was simulated with `adb shell cmd connectivity airplane-mode enable|disable`;
the second device was simulated with a development-only button that edits a note directly on the server.

| # | Test | Result |
|---|---|---|
| 1 | Cold start opens Home straight from the local database (no spinner wait for the network); first sync pulls the account's notes | Pass (found and fixed: Home kept showing "0 notes" after the first sync because open screens did not refresh when sync brought in data; they now refresh) |
| 2 | Sync dialog (cloud icon): "Everything is up to date", last synced "just now", waiting 0 | Pass |
| 3 | Airplane mode on: indicator switches to the offline icon within seconds; dialog says "Offline: changes are saved on this phone..." | Pass |
| 4 | Create notes offline (title typed, autosave shows "Saved"), note count increases | Pass |
| 5 | Dialog while offline shows "Waiting to upload: 3" | Pass |
| 6 | Airplane mode off: all 3 changes upload by themselves (waiting 3 -> 0, "just now") without pressing anything | Pass |
| 7 | Same-note conflict: sync paused, title edited on the phone, the same note edited "on another device" (server v1 -> v2), sync resumed. Result: server title kept, phone text saved as "<title> (conflict copy)", notice "Edited on two devices" in the dialog, "Dismiss notice" works. Nothing lost | Pass |
| 8 | Force-stop and restart: all data present immediately from SQLite | Pass |
| 9 | Dev self-test, 14 steps incl. new "local create reaches Firestore, trash and permanent delete sync" and auto-purge on the local database | Pass (after the fixes below) |

### Bugs found on the device (all fixed)
1. **Updates were rejected by the security rules (`permission-denied`) while creates worked.** The sync sent `createdAt` back on updates; the server value has microsecond precision, ours is rounded to milliseconds, and the rules require `createdAt` to be unchanged. The Jest fake server compared at millisecond precision and could not catch it. Fix: never send `createdAt` on an update; regression test `firestorePayload.test.ts`. After the fix the stuck changes uploaded and the outbox emptied.
2. **Silent failure:** the dialog said "Everything is up to date" while refused changes were still being retried (the "Could not upload" counter only counts entries that gave up after 8 attempts). The dialog now shows "Some changes were refused by the server and are being retried" with the server's message.
3. **Stale lists:** screens only reloaded on focus. Added a refresh when sync brings in server changes (Home, Notes, Tasks, Checklists, Calendar, Trash, Organize, Collection, Task detail).
4. **Ghost records:** a note created and permanently deleted on the server between two syncs was never removed locally (a normal pull cannot see a hard delete). The app now does a full resync (which prunes) automatically once every 24 hours; "Full resync" is also in the dialog.
5. Auto-purge self-test step rewritten for the local database (it exercised the Firestore copy, which the app no longer uses for the trash).

### Observations that are not app defects
* Typing in the editor with `adb input text` after pressing Enter in the title closed the editor: Enter moves keyboard focus to the Back button and the following space activates it. A touch keyboard does not do this.
* Fast Refresh after editing `src/sync/runtime.ts` re-creates the runtime and shows "Not signed in" until the app is restarted (development only).

### Not tested on a device in M10
Tasks created / completed offline and recurring-task completion (covered only by the Jest simulation); checklists and folders offline; two real devices at the same time; very large data sets and the first-sync time with thousands of records; sync interrupted by killing the app mid-upload; the 90-second timer and foreground trigger observed over time; the per-note "upload pending" icon (implemented, not seen on screen because uploads finished within seconds); account switch on one phone (each account has its own database file; not exercised); light theme and landscape.

## M11 - Reminders and notifications (run 2026-11-16, Pixel 8 / Android 15 emulator; debug build, dark theme)

Reminders were created with a development-only button (task with a reminder 60 s away) so the real data-change scheduling path was used.
"App closed" below means `adb shell am kill` of the app process (not force-stop, which would also remove the alarms).

| # | Test | Result |
|---|---|---|
| 1 | Profile > Reminders shows "not allowed yet"; "Allow notifications" shows the Android 13+ permission dialog; after Allow the section says notifications are allowed | Pass |
| 2 | "Send test notification" while the app is in the background: notification appears on channel "Task reminders" (importance high) with Mark done / Snooze 10 min | Pass |
| 3 | Task with reminder in 60 s, app process killed: Android holds an RTC_WAKEUP alarm (dumpsys alarm), the notification appears on time with title, "Due <date time> - High priority" | Pass |
| 4 | Two reminders at once are grouped; each expands to show its buttons | Pass |
| 5 | Mark done pressed with the app closed: the task is Completed, saved locally, uploaded (outbox 0), notification removed | Pass (the first check was too early: the cold start of the background task takes several seconds) |
| 6 | Snooze 10 min with the app closed: shown notification removed, a new alarm 9.9 minutes away | Pass |
| 7 | Tap the notification body with the app closed: the app starts and the task detail opens (title, priority, due and reminder time correct) | Pass after fix (see below) |
| 8 | Completing a task in the app cancels its alarm (alarm count 13 -> 12) | Pass |
| 9 | Reboot: alarms are gone after boot and Notifee's boot receiver restores the pending one (checked after waiting; the first look was too early) | Pass |
| 10 | Log out: the pending alarm disappears; log in again: it is re-created from the local database | Pass |
| 11 | Notification icon: monochrome notebook-with-check icon (the first build showed a generic square) | Pass after fix |

### Defects found on the device (all fixed)
1. **Crash when opening the app from a notification (or returning after Android killed the process):** "IllegalStateException: Screen fragments should never be restored" from react-native-screens. `MainActivity.onCreate` now calls `super.onCreate(null)`.
2. **The permission prompt would never have appeared from the task editor:** the code asked only when the state was "unknown", but Android reports "denied" for "never asked". It now asks once and remembers that it did.
3. Generic square notification icon replaced by a proper small icon.

### Not tested in M11
Android 12 or older (alarm permission flow, no notification permission); the user turning "alarms and reminders" off in system settings (the Profile hint exists, not triggered); Doze / battery saver over long periods and OEM battery managers on real phones; a reminder whose time passes while the phone is off; recurring-task Mark done from the notification (covered by the shared completion code and unit tests, not pressed on the device); more than 60 pending reminders; light theme and landscape.

## M12 - UI refinement (run 2026-11-16, Pixel 8 / Android 15 emulator; debug build)

| # | Test | Result |
|---|---|---|
| 1 | Light theme: Profile, Home, All notes, Tasks, Calendar, Checklists, Trash, Splash | Pass (readable contrast, status-bar icons dark, note pastel colours and priority / overdue colours legible) |
| 2 | Profile > Notes: colour swatches (selected one shows a check and a thick outline) and sort chips | Pass |
| 3 | Filter chips (Tasks "All", Trash, ...) in the light theme | Fail before the fix: selected and unselected looked the same. Pass after: selected = filled with check mark, others outlined |
| 4 | Landscape Home | Before: two giant columns. After: 4 columns |
| 5 | Landscape notes list: 2 columns; grid: 4 equal columns; toggle icon switches; setting remembered | Pass |
| 6 | Portrait grid: 2 equal columns, a lone pinned note keeps a normal card width | Pass |
| 7 | Landscape note editor with keyboard | Fail before: Android's full-screen keyboard mode covered the whole editor. After: title, one line of text and the formatting toolbar are visible above the keyboard |
| 8 | Landscape Calendar | Pass |
| 9 | System font scale 1.5: Home tiles, FAB menu, Tasks list (metadata wraps), Task form | Pass (after fixing the Priority control, see 10) |
| 10 | Font scale 1.5: Priority control showed "Medi..." / "Urge..."; Profile sort showed "Modifie..."; Trash retention control overflowed the right margin; switch title cut off | Fail before. Pass after (wrapping chips, multi-line title) |
| 11 | Font scale and rotation restored afterwards | Done |

### Not tested in M12
Login / register / onboarding in landscape and with large fonts; the Checklist editor, Organize screens and the Search screen in landscape or at 1.5x font; the task form in landscape; the dark-theme notes grid and the dark-theme Priority / Sort / Retention chips (the filter chips were checked in dark on the Tasks screen only); font scale above 1.5; a tablet; TalkBack (labels added from code review only); display size / zoom changes.

## M13 - Full pass and robustness (run 2026-11-16, Pixel 8 / Android 15 emulator, 1080x2400, live Firestore; debug build)

Matrix with every suite and device case: `TEST_CASES.md`. New runs in this milestone:

| # | Test | Result |
|---|---|---|
| 1 | Login: empty submit ("Email is required" / "Password is required"), malformed email ("Enter a valid email"), wrong password ("Incorrect email or password.") | Pass |
| 2 | Forgot password: empty and malformed email rejected, nothing sent | Pass |
| 3 | Register: empty ("Name / Email is required"), 5-character password ("At least 6 characters"), mismatch ("Passwords do not match"); no account created | Pass |
| 4 | Register in landscape (centred column, scrollable, red error text) | Pass |
| 5 | Login at font scale 1.5 | Pass after fix (links row now wraps) |
| 6 | Change the system font size while on the Register screen with text typed | Fail before (app restarted, back on Login). Pass after adding fontScale / density to configChanges: screen and text kept |
| 7 | First run: clear app data, onboarding 3 slides, Get started, sign in, first sync (home in 17 s on this emulator; 16 notes, 17 tasks, 2 checklists, 2 folders downloaded, outbox 0) | Pass (onboarding slide 1 said "attachments": corrected) |
| 8 | Airplane mode: create a task, a checklist with 2 items and a folder through the UI; outbox shows 3 upserts; reconnect: outbox empty within 30 s; full resync (re-reads everything and prunes) still has all three | Pass |
| 9 | Create a note offline, force-stop the app, restart while still offline-queued: the note and its queued upload are there; after reconnect the upload completes (outbox 0) | Pass |
| 10 | Rotate to landscape and back and send the app to the background while editing a note | Pass (text kept, note saved and synced) |
| 11 | Stress: 300 notes created in 17-19 s; 337 documents load in 83 ms; search "stress alpha" 52 ms (22 correct hits); first list page 82 ms; all 300 uploaded while being created | Pass |
| 12 | Stress cleanup: trash + permanent delete of 300 notes, outbox drains in about a minute with 0 retries | Pass |
| 13 | After cleanup, full resync: **59 ghost + 236 live stress notes were still there** | Fail: two races (see below). After the fixes: create 300, delete 300, full resync leaves 0 stress notes and the real data intact (19 notes, 19 tasks, 3 checklists, 3 folders) |

### Defects found (all fixed)
1. **Deleted notes coming back (data integrity).** Created and permanently deleted while the upload of the creation was in flight: the local delete assumed the server never saw it, the upload landed, and the note reappeared as a live note after the next full resync. Fix in `markPushed`; unit test reproduces the race with a hook in the fake server.
2. **Trashed ghosts.** A pull between the local permanent delete and the server delete re-inserted the record. Fix in `applyRemote`; unit test.
3. Font-size change restarted the app (manifest).
4. Onboarding text promised attachments; login links did not wrap at large fonts.

### Not tested in M13
Offline cold start of the app (a debug build cannot start without the development PC; test with the release APK in M14); two real devices; Android 12 or older; battery managers; slow or lossy networks; release-build performance. The first sync is also only measured on this emulator with 37 records. Test-account debris from these runs ("M13 ..." note, task, checklist, folder) remains.

## M14 - Release build and final regression (run 2026-11-16, Pixel 8 / Android 15 emulator, live Firestore)

Build: release APK, 90 MB (4 architectures), debug-signed, Hermes bytecode, JavaScript embedded, not debuggable. Installed over the debug build with Metro stopped and `adb reverse` removed.

| # | Test | Result |
|---|---|---|
| 1 | Release build compiles (first attempt: Maven download timeout; second: success) | Pass |
| 2 | APK properties: package, versionName 1.0, not debuggable (flags HAS_CODE only), certificate = Android Debug | As expected |
| 3 | Airplane mode on, force-stop, cold start: launch 892 ms (am start -W), JavaScript running, the user is still signed in and sees the local data (All notes with all notes, tags, colours) | Pass |
| 4 | The pending-upload cloud icon is visible on a note with an unsent change (first time seen on screen) | Pass |
| 5 | Create a note offline in the release build, autosave shows Saved | Pass |
| 6 | Sync dialog offline: "Offline ... Waiting to upload: 2"; after reconnecting: "Everything is up to date ... Waiting to upload: 0" | Pass |
| 7 | Profile in the release build has no Developer section | Pass |
| 8 | Notifications: permission was reset by an earlier data clear, the section said so, the button was disabled; Allow notifications then Allow, then Send test notification arrives with Mark done / Snooze 10 min | Pass |
| 9 | Automated: tsc clean, 139 unit tests, 30 rules tests (npm run test:rules) | Pass |

### Observations
* A long Gradle build plus the emulator exhausted memory once: Android services vanished and the load average reached ~280. Restarting the emulator fixed it (not an app issue).
* After the reboot the app reopened on the All notes screen rather than Home. Not investigated; the Android task was most likely restored by the system.

### Not tested in M14
A real phone; installing over a build signed with another key; a minified build; two devices; reminders firing from a task created on the release build (the same scheduler was tested on the debug build; only the test notification was sent from the release build); long-running behaviour.

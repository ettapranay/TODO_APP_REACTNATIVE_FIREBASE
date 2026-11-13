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

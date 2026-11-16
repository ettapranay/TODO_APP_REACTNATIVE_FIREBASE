# Development Progress

Architecture: React Native 0.88 (CLI) + TypeScript, React Native Firebase 27 (Auth, Firestore), Firebase project
`to-do-reactnative-project` (Spark plan). The earlier SQL Server / ASP.NET plan was dropped.

| Milestone | Status | Notes |
|---|---|---|
| M1 Project inspection + Firebase config | Done | CLI project, package `com.pranay.notestasks`, google-services.json in place (git-ignored) |
| M2 React Native Firebase integration | Done | Auth + Firestore verified on emulator (register, login, write, server read) |
| M3 Authentication | Done (emulator-tested) | Splash, onboarding, login, register, reset, profile, theme, session persistence. See ANDROID_DEVICE_TEST_REPORT.md |
| M4 Firestore layer + rules hardening | Done (tested) | Models, payload builders, repositories, hardened rules + indexes deployed; 19 rules tests + 12-step on-device self-test pass |
| M5 Notes + rich text | Done (emulator-tested) | CRUD, autosave, rich-text editor, pin/archive/trash/duplicate/share/color/tags, plain-text mode. Archive + Trash views included (partly M9) |
| M6 Checklists | Done (emulator-tested) | CRUD, items add/edit/delete/reorder/complete, progress, move-completed preference, convert to task, duplicate, trash |
| M7 Tasks | Done (emulator-tested) | CRUD, priority/status, due/start/time, reminder presets, recurrence with atomic completion, subtasks, views (All/Today/Upcoming/Overdue/Important/Completed), calendar |
| M8 Folders, categories, search | Done (emulator-tested) | Folder/category CRUD + color, assignment from all editors, detail pages, safe delete, local search with filters/suggestions/recent/tags |
| M9 Archive and trash | Done (emulator-tested) | Unified Trash (5 types), restore / delete forever / empty, retention 7-90 days, automatic cleanup on app start, archive + archived search |
| M10 Offline SQLite + sync | Done (emulator-tested: notes; tasks/checklists via unit tests) | SQLite is the source of truth, outbox + background sync, field-level merge with conflict copies, sync status UI, local search/trash. See `OFFLINE_SYNC_ARCHITECTURE.md` |
| M11 Reminders / notifications | Done (emulator-tested on Android 15) | Task reminders as exact Android alarms (Notifee), works with the app closed, Mark done / Snooze buttons, tap opens the task, survives reboot, cleared on sign-out |
| M12 UI refinement | Done (emulator-tested: light theme, landscape, 1.5x font) | Light theme verified, default note colour / sort settings, notes list/grid toggle, responsive columns, landscape keyboard fix, clear selected-chip state, large-font fixes, accessibility labels. See `UI_UX_DESIGN.md` |
| M13 Emulator testing | Done on the emulator (see limits) | Full pass incl. first run, auth validation, offline create, kill resilience, rotation, 300-note stress test; 2 sync data-loss races found and fixed. `TEST_CASES.md`. Offline cold start needs the release APK (M14) |
| M14 Regression + APK | Done on the emulator (release build) | Release APK built and tested offline cold start; signing via optional keystore.properties (debug key until you add yours); final docs. `FINAL_COMPLETION_TABLE.md` |

## Build notes
- Kotlin: Firebase 25 artifacts need the `-Xskip-metadata-version-check` flag (root `android/build.gradle`).
- Babel: `@babel/plugin-transform-export-namespace-from` is required for Zod 4.
- Run Gradle from PowerShell inside `android/` (`.\gradlew.bat`).
- Rules tests: `npx firebase-tools@13.35.1 emulators:exec --only firestore --project to-do-reactnative-project "npx jest -c tests/jest.rules.config.js"` (firebase-tools 15 needs JDK 21).

### M5 notes
- Editor: `@10play/tentap-editor` (TipTap in a WebView, MIT, maintained) + custom bridges for alignment, font size and select-all (`src/editor/bridges/`).
  The web part is built with Vite into one HTML string: **re-run `npm run build:editor` after changing `editor-web/` or `src/editor/bridges/`**.
- Android 15 is edge-to-edge: screens add the keyboard height themselves (`src/hooks/useKeyboardHeight.ts`); `KeyboardAvoidingView` does nothing there.
- Archive and Trash reuse the notes list screen (`view` param). Folders, categories, search, checklists and tasks are still to do.

### M6 notes
- Checklists are their own collection (`users/{uid}/checklists`), shown on a dedicated screen. Items are embedded (max 500). Pure logic and 9 unit tests: `src/utils/checklist.ts`, `__tests__/checklist.test.ts`.
- "Move completed to bottom" is stored per checklist (`moveCompleted`); the default for new checklists is a local setting (Profile screen).
- Reordering uses up/down buttons in a reorder mode (no drag-and-drop library; avoids extra native dependencies).
- Convert to task: ONE task per checklist, items become subtasks (max 100); the checklist is kept.

### M7 notes
- Recurring completion is ONE atomic Firestore batch: mark the task completed + create the next occurrence with a deterministic id (`<series root>-<next due ms>`).
  A repeat, double tap or second device fails (version check + existing id) instead of duplicating. Proven in rules tests and on the emulator.
- The next occurrence is the first due date AFTER now (no pile of past-due copies); start date / reminder shift by the same distance; subtasks reset.
- Known limitation: after a month-end clamp (31st -> 28th) a monthly series continues from the clamped day. Reopening a completed recurring task does not delete the occurrence already created.
- A due date without a time is stored as 23:59 so it is not overdue until the day ends. A task deliberately set to exactly 23:59 is displayed as date-only.
- The calendar shows each task on its stored due date only (it does not project future occurrences) and loads up to 100 tasks per month.
- Reminders: M7 stores `reminderAt` (presets follow the due date); notification scheduling is M11. Folder / category pickers come with M8.
- Tests: 43 unit tests (recurrence, views, form validation, reminder presets, checklist, rich text) + 23 rules tests (`tests/rules.test.js`).

### M8 notes
- **Search = local search over an in-memory corpus** (`src/utils/search.ts`, `src/services/search/searchService.ts`). Firestore cannot search inside text, so the most recent 300 notes, 300 tasks and 300 checklists
  (non-deleted, archived notes included) are loaded once (up to ~900 reads) and cached for 5 minutes or until the app writes something. Matching is case- and accent-insensitive; every word must match
  (AND) in title, content, checklist items / subtasks, tags or folder name; title > tag > folder > item > content ranking. Limitation: older items beyond the cap are not searchable until M10 (SQLite copy).
- **Folders and categories** share one implementation (name + color). Notes, tasks and checklists can be in one folder; notes and tasks can have one category.
- **Safe delete policy:** nothing inside is deleted. Items are detached in write batches (version-checked, all-or-nothing per batch of 400); only then is the folder moved to the trash. A conflict aborts before the folder is deleted. Trashed items keep a dangling reference, which the UI treats as "no folder".
- New composite indexes (22 total now): notes/tasks by (isDeleted, updatedAt), (folderId, isDeleted, updatedAt), (categoryId, isDeleted, updatedAt); checklists by (folderId, isDeleted, updatedAt).
- Tests: 55 unit tests (search engine: 12) and 26 rules tests (detach batch: 3).

### M9 notes
- **Soft delete everywhere, one Trash.** Notes, tasks, checklists, folders and categories are only soft-deleted (isDeleted + deletedAt). The Trash screen lists all five, restores (version-checked), deletes forever (confirmation) or empties the trash (per filter).
  The rules allow permanent deletion of notes / tasks / checklists only when they are already in the trash; a batch containing a live item is refused as a whole (rules test).
- **Retention:** default 30 days, choices 7 / 14 / 30 / 60 / 90 (stored on the device in the settings store). Days left = deletedAt + retention - now, rounded up; the label and the purge use the same rule (unit-tested).
- **Automatic cleanup runs on the device** (the free plan has no server / Cloud Functions): 5 seconds after start-up, at most once per 12 hours per user, at most 100 items per type per run; failures (e.g. offline) are ignored and retried at the next start. Cost: up to 5 small queries per run.
- Archive stays notes-only (as specified): Archive screen, unarchive, archived notes hidden from search unless the Archived chip is on.
- Indexes (25 total): added (isDeleted, deletedAt desc) for checklists, folders, categories. The expired-items query reuses the descending index (an ascending query would need another one).
- Tests: 63 unit tests (trash logic: 8) and 30 rules tests (trash: 4).

### M10 notes
- **Offline-first:** the screens use local repositories (op-sqlite, one database file per user). The Firestore SDK cache is disabled; `src/sync` pushes an outbox (coalesced per record, batched, retry with backoff) and pulls changes by `updatedAt`. Full design: `OFFLINE_SYNC_ARCHITECTURE.md`.
- **Conflicts:** field-level three-way merge; text edited on both sides keeps the server text and saves the phone's text as "(conflict copy)". Verified on the emulator with a staged two-device edit.
- **Search and trash are local** (no 300-item cap, no Firestore reads, work offline). Preferences and reminders still go straight to Firestore (reminders move to the local store in M11).
- **Sync UI:** cloud icon in the Home app bar (up to date / syncing / offline / error), details dialog (last sync, waiting, refused, conflicts, Retry failed, Sync now, Full resync), small upload icon on note cards with unsent changes.
- **Found only on the device (unit tests missed it):** updates were refused by the rules because `createdAt` was sent back with millisecond precision. Fixed + regression test. Other fixes: stale lists after a pull, silent retry display, daily full resync to remove records deleted elsewhere.
- Dev-only tools in Profile: pause/resume sync and "edit newest note as other device" (used to stage conflicts).
- Tests: 120 unit tests in 12 suites (sync merge 17, local repositories 14, sync engine 22, payload 4) and 30 rules tests.
- Known limits: reminders/preferences not offline yet; non-text field conflicts resolve by most recent edit; SQLite not encrypted; hard deletes made elsewhere are noticed at the next daily full resync (or "Full resync").

### M11 notes
- **What is a reminder:** the `reminderAt` of an open task (set with the presets in the task form). The Firestore `reminders` collection from the original design is not used; reminders are derived from the tasks, so they sync for free and cannot get out of step with the task.
- **Planning is pure and unit-tested** (`src/reminders/plan.ts`): open, not deleted, reminder in the future, soonest first, at most 60 alarms (Android limits alarms per app; the rest are planned later as the soonest ones fire). `reconcile` compares with what is scheduled and only schedules new / changed ones (signature = time + title + body) and cancels the rest. A snooze (`snooze-<taskId>`) is kept while its task is open.
- **Scheduling** (`src/reminders/scheduler.ts`, Notifee 9.1.8): re-planned at start-up and after every local change or sync that changed data (1.5 s debounce). Exact alarms via `USE_EXACT_ALARM` (Android 13+) / `SCHEDULE_EXACT_ALARM` (<= 12). Note: `USE_EXACT_ALARM` is meant for alarm / calendar apps; fine for a sideloaded APK, Google Play review could question it for a to-do app.
- **Notification buttons** (`src/reminders/events.ts`): *Mark done* opens the local database in a background JS task, completes the task (a recurring task gets its next occurrence), uploads in the background and re-plans; *Snooze 10 min* schedules a one-off reminder. Tapping the notification opens the task (also from a cold start, via the initial notification).
- **Permission:** asked once, when a task with a reminder is first saved (Android 13+ reports "denied" for both "never asked" and "refused", so the app remembers it asked). Profile > Reminders shows the state, has Allow / Open phone settings / Send test notification.
- **Privacy:** every scheduled and shown notification is cancelled on sign-out.
- **Fixed during M11:** the app crashed when opened from a notification after Android had killed the process ("Screen fragments should never be restored", react-native-screens); `MainActivity` now starts without saved state, which also protects normal returns after memory reclaim.
- Dev-only: Profile > Developer > "Create task, reminder in 1 min".
- Tests: 131 unit tests in 13 suites (reminder planning: 11).
- Known limits: reminders only for tasks (notes have none); no per-task custom snooze length; a phone that is off at the reminder time shows nothing later (missed reminders are not replayed); Android 12 and older not tested.

### M12 notes
- **Settings added:** default colour for new notes (swatches, previewed in the current theme) and default sort; both persisted on the device. The editor already used the default colour.
- **Notes list / grid:** toggle in the notes app bar (remembered). Columns follow the window width (`src/utils/layout.ts`, 8 unit tests): list 1 / 2, grid 2 / 3 / 4; Home tiles 2 / 3 / 4.
- **Selected state:** the Tasks / Trash / Search filter chips looked identical selected and unselected in the light theme. New `FilterChip`: outlined off, filled + check mark on. Also used for Priority, Status, Sort and Trash retention.
- **Large fonts (system scale 1.5):** Priority ("Medi...", "Urge...") and Profile sort ("Modifie...") truncated; the Trash retention control ran past the right margin even at normal size; a switch title was cut off. All fixed with wrapping chips / multi-line titles.
- **Landscape:** Android's full-screen keyboard (extract UI) covered the editor: `disableFullscreenUI` on all 13 text inputs. With the keyboard open in landscape the note editor hides its app bar so the text and toolbar are visible. Forms are capped at 640 dp wide.
- **Accessibility:** labels on 11 icon-only buttons.
- Tests: 137 unit tests in 14 suites.
- Left as is: the `Untitled` / `Reminder test ...` / `Offline note ...` records from earlier device tests are still in the test account.

### M13 notes
- **Two sync races found by the 300-note stress test and fixed** (both with failing-first unit tests):
  1. A record created and permanently deleted while its upload was in flight: the local delete assumed "never reached the server", the upload landed anyway, and the next pull / full resync brought the note back **live**. `markPushed` now queues the server delete when the local row is gone.
  2. A pull arriving between the local permanent delete and the server delete re-inserted the record as a trashed ghost. `applyRemote` now ignores a pulled document while a delete for it is queued.
- **Manifest:** `fontScale|density|layoutDirection` added to `configChanges`: changing the system font size no longer restarts the app and loses the open screen.
- **Copy:** onboarding no longer promises attachments.
- **Scale numbers (emulator, debug build):** 300 notes created in 17-19 s (62 ms each, one transaction each), 337 documents loaded for search in 83 ms, search 52 ms, first list page 82 ms, 300 permanent deletions uploaded in about a minute without a single retry.
- **Harness lessons (not app bugs):** tapping the Save button right after hiding the keyboard with the ESC key sometimes did nothing (one real tap with the keyboard open always works); the debug build cannot cold-start while airplane mode is on because it loads its JavaScript from the development PC.
- Dev-only Profile tools added: stress create / measure / delete.
- Tests: 139 unit tests in 14 suites, 30 rules tests.

### M14 notes
- **Release build:** `cd android; .\gradlew.bat :app:assembleRelease` (first attempt failed on a Maven download timeout; retried with `-Dorg.gradle.internal.http.connectionTimeout=180000 -Dorg.gradle.internal.http.socketTimeout=180000`). Output 90 MB universal APK (armeabi-v7a, arm64-v8a, x86, x86_64), Hermes bytecode, JavaScript embedded, **not debuggable**, ProGuard/minify left off (as in the template).
- **Signing:** `android/app/build.gradle` uses `android/keystore.properties` (git-ignored) when present, otherwise the debug key with a build warning. No key or password was created for you.
- **Verified on the release build (Metro stopped):** cold start in airplane mode in 0.9 s showing local data; offline note creation; pending-upload icon; reconnect sync (2 waiting to 0); notification permission and test notification; the Developer section is hidden.
- **Also:** `test:rules` script fixed; FEATURE_COMPARISON rewritten from the original placeholder; README and 6 docs written.
- Emulator note: a long Gradle build plus the emulator exhausted memory once (load average ~280, Android services gone); restarting the emulator fixed it.

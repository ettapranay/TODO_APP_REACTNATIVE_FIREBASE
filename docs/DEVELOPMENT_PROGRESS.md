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
| M8 Folders, categories, search | Not started | |
| M9 Archive and trash | Not started | |
| M10 Offline SQLite + sync | Not started | |
| M11 Reminders / notifications | Not started | |
| M12 UI refinement | Not started | |
| M13 Emulator testing | Partial (M3 only) | |
| M14 Regression + APK | Not started | Release signing keystore not yet configured |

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

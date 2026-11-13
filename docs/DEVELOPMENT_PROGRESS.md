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
| M7 Tasks | Not started | |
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

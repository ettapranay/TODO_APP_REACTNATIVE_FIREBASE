# Project overview

**Notes & Tasks** is an Android app for notes, checklists and tasks with reminders. It is offline-first: everything works without a connection and
syncs with the user's own Firebase account when one is available. The design is original (Material 3, teal palette), inspired by the idea of a
simple notes app; no third-party app's assets are used.

## What it does
* **Notes** with a rich-text editor (headings, lists, bold / italic / underline / strike, alignment, size, colour, highlight) or plain text; pin, archive, colour, tags, share, duplicate; list or grid view.
* **Checklists** with progress, reorder, optional "completed items to the bottom", convert to a task.
* **Tasks** with priority, status, subtasks, start / due date and time, recurrence, calendar month view, Today / Upcoming / Overdue / Important / Completed views.
* **Reminders** for tasks: exact-time notifications that work with the app closed, with *Mark done* and *Snooze 10 min* buttons; tapping opens the task.
* **Folders and categories**; deleting one never deletes its content.
* **Search** across everything (notes, tasks, checklists, tags, folders) from the phone's own copy, so it is instant and works offline.
* **Trash** shared by all item types with a retention period (7-90 days) and automatic cleanup; **Archive** for notes.
* **Sync**: a cloud icon shows up to date / syncing / offline / error; conflicts keep both versions ("conflict copy").
* Light / dark / system theme, landscape, large system fonts.

## What it deliberately does not do
Attachments, drawing, voice notes, widgets, app lock, sharing a note with another user, and any server of its own. See `FEATURE_COMPARISON.md`.

## Technology
| Layer | Choice |
|---|---|
| App | React Native 0.88 (new architecture, Hermes), TypeScript, React 19 |
| UI | React Native Paper (Material 3), React Navigation (native stack) |
| State | zustand (small stores), react-hook-form + zod (forms) |
| Local database | SQLite via `@op-engineering/op-sqlite` |
| Cloud | Firebase on the free Spark plan: Authentication (email + password) and Cloud Firestore, accessed with React Native Firebase (modular API) |
| Rich text | TipTap running in a WebView (`@10play/tentap-editor`) plus a few custom extensions, built with Vite into `src/editor/editorHtml.ts` |
| Notifications | Notifee (exact alarms, actions, boot restore) |
| Tests | Jest (139 unit tests), Firestore rules tests on the emulator (30) |

There is **no backend server**: the earlier idea of an ASP.NET / SQL Server API was dropped. Security is enforced by Firestore security rules.

## Project layout
```
App.tsx, index.js          app entry (index.js registers the notification background handler)
src/models                 domain types
src/repositories           payload builders, local (SQLite) and Firestore repositories
src/sync                   local store, outbox, sync engine, merge, runtime
src/services               use-case level services (notes, tasks, checklists, organisation, search, trash, auth)
src/reminders              reminder planning, scheduler, notification actions
src/store                  zustand stores (auth, settings, notes, sync)
src/screens, components    UI
src/utils                  pure, unit-tested logic (recurrence, search, trash, layout, ...)
src/editor, editor-web     the rich-text editor bundle and its source
android/                   native project (release signing via keystore.properties)
firestore.rules, firestore.indexes.json, tests/    rules, indexes and rules tests
docs/                      this documentation
```

## Status
All fourteen milestones are done and committed; see `DEVELOPMENT_PROGRESS.md` (history), `FINAL_COMPLETION_TABLE.md` (what is done and what was tested) and
`TEST_CASES.md` (test matrix, defects found, what is **not** tested). Testing was on an Android 15 emulator; no physical phone was used.

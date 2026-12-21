# Features

A complete feature inventory of this app: a offline-first React Native notes/tasks/checklists application backed by Firebase, with a local SQLite cache and background sync.

## Tech stack

- **App**: React Native 0.88 (new architecture, Hermes), TypeScript, React 19
- **UI**: React Native Paper (Material 3), React Navigation (native stack + bottom tabs)
- **State**: Zustand stores; forms via `react-hook-form` + `zod`
- **Rich text editor**: TipTap running in a WebView (`@10play/tentap-editor`), built from `editor-web/` with Vite into `src/editor/editorHtml.ts`
- **Offline store**: SQLite via `@op-engineering/op-sqlite` — the local database is the source of truth; a background engine syncs it with Firestore
- **Backend**: Firebase (Spark/free tier) — Email/password Auth + Firestore; no custom server, all authorization enforced by `firestore.rules`
- **Notifications**: Notifee, using exact Android alarms so reminders fire even with the app closed
- **Testing**: Jest (139 unit tests covering sync, merge, recurrence, reminders, search, checklist, trash, etc.) + Firestore Rules emulator tests (30 tests)

## Authentication & onboarding

*`src/screens/auth/*`, `src/services/auth/authService.ts`*

- Onboarding screen for first launch
- Email + password registration and login
- Forgot-password flow (reset email)
- Logout
- Per-user profile document (`users/{uid}`), with display-name update
- No social login or 2FA, by design

## Notes

*`src/models/note.ts`, `NoteEditorScreen`, `NotesListScreen`, `notesService.ts`*

- Rich-text notes (TipTap) or plain text
- Formatting: bold, italic, underline, strikethrough, headings (H1–H3), bullet/numbered lists, text alignment, font size, text color, highlight color
- 10-color note palette with light/dark variants (`theme/noteColors.ts`)
- Pin and archive
- Tags (lowercase, max 50)
- Duplicate note
- Share note via the Android share sheet (plain text)
- List or grid view (choice is remembered)
- Folder/category assignment

## Checklists

*`src/models/organization.ts`, `src/utils/checklist.ts`, `ChecklistEditorScreen`, `ChecklistsListScreen`*

- Up to 500 items per checklist
- Reorder items (move up/down)
- "Move completed to bottom" toggle
- Per-item done state and overall progress percentage
- Convert a checklist (≤100 items) to a task, with items becoming subtasks
- Can be linked to a note

## Tasks

*`src/models/task.ts`, `TasksScreen`, `TaskEditorScreen`, `TaskDetailScreen`, `src/utils/taskViews.ts`, `src/utils/recurrence.ts`*

- Title and description
- Priority: low / medium / high / urgent
- Status: pending / in progress / completed / cancelled
- Start date, and due date+time (or date-only, using a 23:59 sentinel)
- Subtasks
- Recurrence: daily, weekly, monthly, yearly, or a custom interval + weekday, with an optional `until` end date
- Atomic recurring-completion with a deterministic next-occurrence id, which dedupes a double completion made from two devices
- Views: All / Today / Upcoming / Overdue / Important / Completed
- Calendar month view (`CalendarScreen`)

## Reminders & notifications

*`src/reminders/plan.ts`, `src/reminders/scheduler.ts`, `src/utils/reminderPresets.ts`*

- Reminder presets: at due time, 10 minutes before, 1 hour before, 1 day before, morning-of at 9:00, or a custom offset
- Delivered as exact Android alarms via Notifee — fire even while the app is closed
- Notification actions: **Mark done** and **Snooze 10 min**
- Tapping a reminder notification opens the task
- One-time notification-permission prompt, with reminders re-planned afterward
- Reminders are cleared on logout

## Organization (folders & categories)

*`OrganizeScreen`, `CollectionDetailScreen`*

- Folders and categories, each with its own color palette (`theme/noteColors.ts`, `ORG_COLORS`)
- "Safe delete" — deleting a folder or category only detaches its items, never deletes their content
- One folder per item

## Search

*`src/utils/search.ts`, `SearchScreen`*

- Local, instant, fully offline
- Case- and accent-insensitive
- Multi-token search, AND-matched
- Weighted ranking: title > tags/folder > checklist items > body
- Result snippet extraction
- Filters: kind (note/task/checklist), archived, completed, folder, category, tag
- Type-ahead suggestions
- Recent-search history (up to 10 entries)

## Trash (soft delete)

*`src/utils/trash.ts`, `TrashScreen`*

- Unified trash for notes, tasks, checklists, folders, and categories
- Configurable retention period, 7–365 days (default 30)
- Automatic cleanup of expired items
- Restore from trash
- Days-left-until-permanent-deletion display

## Offline-first sync

*`src/sync/*`, `docs/OFFLINE_SYNC_ARCHITECTURE.md`*

- SQLite is the source of truth; a background engine pushes/pulls to Firestore
- Sync triggers: app startup, network reconnect, app foregrounded, 1.5s debounce after an edit, every 90 seconds, or manually (Sync now / Retry failed / Full resync)
- Outbox coalescing of rapid local edits
- Batched atomic writes with a per-item fallback if a batch fails
- Exponential backoff on failure (5s → 1h, up to 8 attempts)
- Field-level, 3-way conflict merge: independent field changes from two devices are both kept, tag sets are merged, conflicting text is preserved as a "(conflict copy)", other fields fall back to last-writer-wins
- Optimistic-concurrency version counter on every record
- Daily full resync to catch deletions made on another device
- Two data-integrity races identified and fixed (delete-during-upload; pull racing a local/server delete — see milestone M13)

## Theming, UI & accessibility

*`docs/UI_UX_DESIGN.md`, `src/theme/*`, `src/utils/layout.ts`*

- Material 3 theme (teal), with light / dark / system options
- Responsive grid column counts based on screen-width breakpoints
- Landscape layout and keyboard handling
- Large-font-safe wrapping for chips and labels
- Accessibility labels on icon-only buttons; 44–48dp touch targets
- Sync status indicator: up to date / syncing / offline / error

## Security

*`firestore.rules`, `tests/rules.test.js`*

- Per-user data ownership under `users/{uid}/...`
- Rules validate exact schema, types, enums, and field lengths, mirroring `src/repositories/payloads.ts`
- `createdAt` is immutable; `updatedAt` is server-set
- Strict version-increment check for optimistic concurrency (violations raise a `ConflictError` client-side)
- Hard delete is only permitted after a record has been soft-deleted
- Covered by 30 Firestore Rules emulator tests

## Settings & profile

*`ProfileScreen`, `Preferences` model*

- Theme choice (light/dark/system)
- Default note color, default sort order, default task priority
- Trash retention period (days)
- Default for "move completed checklist items to bottom"
- Reminders enabled toggle, and default snooze duration
- Send-test-notification action

## Release & build

*`docs/INSTALLATION_GUIDE.md`*

- Verified offline release build
- Android release signing configured via `keystore.properties`

## Deliberately out of scope

Attachments/images in notes, drawing/sketches, voice notes, home-screen widgets, app lock/encryption, social sign-in, sharing a note between users, assigning an item to more than one folder, and task dependencies/assignees are not implemented.

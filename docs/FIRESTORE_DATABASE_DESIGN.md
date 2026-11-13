# Firestore Database Design

Project `to-do-reactnative-project` (Spark plan), database `(default)`, location asia-south1.
Source of truth: `firestore.rules`, `firestore.indexes.json`, `src/models/*`, `src/repositories/payloads.ts`.

## Collections

All data is per user: `users/{uid}/...`. `{uid}` is always the Firebase Auth uid; the rules compare it with `request.auth.uid`.

| Path | Purpose |
|---|---|
| `users/{uid}` | Profile: `displayName`, `email`, `createdAt`, `updatedAt` |
| `users/{uid}/notes/{noteId}` | Notes (plain, rich text, checklist-backed) |
| `users/{uid}/tasks/{taskId}` | Tasks (subtasks and recurrence embedded) |
| `users/{uid}/checklists/{id}` | Checklists (items embedded, max 500) |
| `users/{uid}/folders/{id}` | Folders |
| `users/{uid}/categories/{id}` | Categories |
| `users/{uid}/reminders/{id}` | Reminders (targetType + targetId reference a task/note) |
| `users/{uid}/settings/preferences` | Synced preferences (single document) |

Document ids are generated on the client (`doc(collection)` auto-id), so offline-created records keep a stable identity.
Relationships are by id (`folderId`, `categoryId`, `noteId`, `targetId`), never by embedding. Deleting a folder does not delete notes:
the app moves its notes to "no folder" (`folderId = null`) first (implemented with folders UI in M8).

## Common fields (every entity except profile/preferences)

| Field | Type | Notes |
|---|---|---|
| createdAt | timestamp | server time, or the original client time for offline-created records (never in the future); immutable |
| updatedAt | timestamp | must equal server time of the write (`serverTimestamp()`) |
| version | int | 1 on create; every update must be exactly previous + 1 (optimistic concurrency) |
| isDeleted | bool | soft delete (trash) |
| deletedAt | timestamp / null | |
| deviceId | string (optional, <= 64) | originating device, for sync diagnostics |

## Entity fields

**notes**: title (<=300), content (<=200000), contentFormat (`plain` / `richtext` / `checklist`), color (<=20), isPinned, isArchived,
folderId|null, categoryId|null, tags (list, <=50; lower-cased and de-duplicated by the app).

**tasks**: title, description (<=20000), priority (`low|medium|high|urgent`), status (`pending|in_progress|completed|cancelled`),
isCompleted (must equal `status == 'completed'`), startDate|dueDate|reminderAt|completedAt (timestamp|null),
recurrence (null or map `{freq: daily|weekly|monthly|yearly|custom, interval: 1..365, unit?, byWeekday?, until?}`),
folderId|categoryId, subtasks (list <=100 of `{id, title, done}`).

**checklists**: title, description, items (list <=500 of `{id, text, done, order}`), moveCompleted, noteId|null, folderId|null.
**folders / categories**: name (1..100), color. **reminders**: targetType (`task|note`), targetId, remindAt, snoozedUntil|null, isActive, repeatFreq.
**preferences**: defaultNoteColor, defaultSort, defaultTaskPriority, trashRetentionDays (1..365), moveCompletedChecklistItems,
remindersEnabled, defaultSnoozeMinutes (1..1440), updatedAt.

### Rich text content (`contentFormat = 'richtext'`)
`content` is a **TipTap / ProseMirror JSON document serialised as a string** (max 200,000 chars), e.g.
`{"type":"doc","content":[{"type":"heading","attrs":{"level":1,"textAlign":"center"},"content":[{"type":"text","text":"Title","marks":[{"type":"bold"},{"type":"underline"}]}]},{"type":"paragraph","content":[{"type":"text","text":"Hi","marks":[{"type":"textStyle","attrs":{"color":"#D32F2F","fontSize":"24px"}},{"type":"highlight","attrs":{"color":"#FFF176"}}]}]},{"type":"bulletList","content":[...]}]}`.
Supported nodes: paragraph, heading (1-3), bulletList, orderedList, listItem, taskList, blockquote, codeBlock, image, hardBreak.
Supported marks: bold, italic, underline, strike, code, link, highlight, textStyle (`color`, `fontSize`). Alignment is the `textAlign` attribute on paragraphs/headings.
Formatting therefore survives save/reload (verified on the emulator through a full app restart). `contentFormat = 'plain'` notes store raw text; converting
rich -> plain is explicit and warns that formatting is removed. Helpers and tests: `src/utils/richText.ts`, `__tests__/richText.test.ts`.
## Security rules (summary)
- Authenticated owner only; everything outside `users/{uid}` is denied.
- Exact key sets, types, lengths and enums per collection (no unexpected fields).
- `updatedAt == request.time`; `createdAt` immutable and <= now; `version == previous + 1` (stale writes fail -> `ConflictError`).
- notes / tasks / checklists can be hard-deleted only when `isDeleted == true`.
- Verified by 19 emulator tests (`tests/rules.test.js`) using the app's real payload builders, plus a live on-device self-test.

## Query patterns and indexes
Every list screen uses a bounded, paginated query (default page 30, max 100, `startAfter` cursor). Composite indexes (`firestore.indexes.json`, deployed):

| Query | Index |
|---|---|
| Active notes by updated / created / title | `isDeleted, isArchived, <sort field>` |
| Pinned notes | `isDeleted, isArchived, isPinned, updatedAt desc` |
| Trash (notes, tasks) | `isDeleted, deletedAt desc` |
| Notes in folder | `folderId, isDeleted, isArchived, updatedAt desc` |
| Open tasks / due range / due from / overdue | `isDeleted, isCompleted, dueDate` |
| Important tasks (priority in high, urgent) | `isDeleted, isCompleted, priority, dueDate` |
| Completed tasks | `isDeleted, isCompleted, completedAt desc` |
| Tasks by status | `isDeleted, status, dueDate` |
| Checklists, folders, categories | `isDeleted, updatedAt desc` / `isDeleted, name` |
| Due reminders | `isDeleted, isActive, remindAt` |
| Sync pull (`changedSince`) | single field `updatedAt` (automatic) |

## Search (limitation)
Firestore has no substring/full-text search, so search is done on the device: `searchService` loads the 300 most recently updated notes, tasks and checklists (non-deleted, archived notes included)
plus all folders and categories, and `src/utils/search.ts` matches them in memory (case/accent-insensitive, every word must match, title > tag > folder > item > content).
Reads: up to ~900 per load; the corpus is cached for 5 minutes and until the app writes data. Items older than the 300 most recent per type are not found until milestone M10 stores everything locally (SQLite).
Recent searches are kept on the device only (AsyncStorage), never in Firestore.

## Folders and categories - delete policy
Deleting a folder or category never deletes content. Every note / task / checklist that references it is first updated (field = null, version + 1) in version-checked write batches; only then is the folder itself soft-deleted.
If an item was changed on another device in the meantime the batch is refused and the folder is not deleted (nothing is lost, the user can retry). Items already in the trash keep a dangling id which the UI shows as "no folder".
## Free-tier considerations
Bounded page sizes, no always-on listeners, local-first reads (M10), batched writes where possible. Details in `FIREBASE_FREE_TIER_GUIDE.md` (to be written).

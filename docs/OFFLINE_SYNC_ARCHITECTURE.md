# Offline storage and synchronisation (M10)

The app is **offline-first**: the screens only ever read and write a SQLite database on the phone. A separate sync engine
copies changes to and from Cloud Firestore in the background. Nothing in the UI waits for the network.

```
 Screens / services
        │  (same repository method names as before)
        ▼
 Local repositories ──► LocalStore (SQLite: entities, outbox, meta, conflicts)
                              ▲                ▲
                  pull/merge  │                │ push (outbox)
                              └──── SyncEngine ┘
                                       │
                                  firestoreRemote  ──►  Cloud Firestore (Spark plan)
```

## Components (`src/sync`, `src/repositories/local`)

| File | Role |
|---|---|
| `schema.ts`, `db.ts`, `opSqliteDriver.ts` | One database file per user (`notestasks-<uid>.db`), WAL mode, versioned migrations. All statements are serialised on one connection. |
| `localStore.ts` | Single source of truth. `entities` (one JSON row per record + indexed columns, `serverVersion`, `dirty`, `baseJson`), `outbox`, `meta` (cursors, last sync), `conflicts` log. |
| `repositories/local/localRepos.ts` | Notes, tasks, checklists, folders, categories on top of the store. Same API as the Firestore repositories (`create`, `update(id, patch, expectedVersion)`, `softDelete`, `restore`, `hardDelete`, lists, `complete`/`reopen`, `deleteSafely`). Ids are generated on the device so a record can be created offline. |
| `engine.ts` | Push, pull, retry. |
| `merge.ts` | Field-level three-way merge. |
| `retry.ts` | Backoff and error classification. |
| `firestoreRemote.ts` | The only code that talks to Firestore. Reads are forced to the server (the SDK cache is disabled), writes are batched. |
| `runtime.ts` | Opens the user's database and decides **when** to sync. |

## When it syncs

* at start-up (the app opens at once from local data, sync runs behind it);
* when the network returns (NetInfo);
* when the app returns to the foreground;
* 1.5 s after any local change (debounced);
* every 90 s while the app is open;
* on demand: *Sync now*, *Retry failed*, *Full resync* in the sync dialog (cloud icon in the Home app bar).

## Writing (push)

Every local change updates the row and puts one entry in the **outbox**. Several edits to the same record are *coalesced*
into one entry, so a note edited 50 times offline is uploaded once.

* Entries are sent in batches of up to 100 as atomic Firestore batches. Each write carries `version = serverVersion + 1`,
  `updatedAt = serverTimestamp()`, exactly the key set the security rules require.
* If a batch fails, the engine falls back to one item at a time so one bad record cannot block the rest.
* **Lost acknowledgement:** if the request timed out but the server did apply it, the next attempt reads the document; when
  it already equals what we meant to send, the entry is simply cleared (no duplicate, no conflict).
* **Server document disappeared** (deleted elsewhere) while we still have local edits: the record is re-created.
* **Deletes:** a permanent delete is only sent for a record that is already in the trash on the server (the rules require it):
  trash first, then delete.
* **Retry:** transient errors (offline, unavailable, timeout) never use up attempts. Other failures back off
  5 s → 15 s → 1 min → 5 min → 15 min → 1 h and stop after 8 attempts; the item is then shown as *Could not upload* and
  can be retried by the user.

## Reading (pull)

Per collection the engine asks for documents with `updatedAt >= cursor − 2 s` ordered by `updatedAt` (the overlap guards
against clock/ordering edge cases; re-applying a document is harmless). *Full resync* ignores the cursor, downloads
everything and **removes local rows that no longer exist on the server** (unless they have unsent changes).

A normal pull cannot see **permanent deletions** made elsewhere (a deleted document simply no longer appears). The app therefore runs a
full resync automatically once every 24 hours.

Payload detail that mattered on a real server: an update never sends `createdAt` (the server keeps its own microsecond value, our copy is
rounded to milliseconds, and the rules require it to be unchanged).

### Two races that unit tests of the happy path missed (found with a 300-note stress test)
* **Delete while the creation is uploading.** A record that was created and permanently deleted before its first upload was acknowledged has no server version locally, so the local delete queues nothing ("never reached the server"). If the upload was already in flight it still lands. When the acknowledgement arrives and the local row is gone, `markPushed` now queues a server-side delete (trash first, then delete) so the record cannot come back.
* **Pull between local delete and server delete.** While a permanent delete is queued, a pulled copy of the same record is ignored instead of being inserted again.

## Conflicts

A conflict exists when a record changed locally (not yet uploaded) *and* on the server. `merge.ts` compares three
versions: the common base (`baseJson`), ours and theirs, **field by field**:

* only one side changed a field → that change wins;
* tags → set-merge (additions from both sides are kept, removals respected);
* text fields (title, content, description, notes) changed on both sides with different values → the **server text stays**
  and our text is saved as a new item titled “… (conflict copy)”. No text is ever silently lost. The sync dialog shows a
  notice until dismissed;
* other fields changed on both sides → the most recent edit wins (server wins a tie);
* groups that must stay consistent (`isDeleted`/`deletedAt`, `status`/`isCompleted`/`completedAt`) are taken from one side
  together.

Local version numbers always increase (`max(local, remote) + 1`), so a screen that still holds an old copy and tries to save
gets a `ConflictError` instead of overwriting newer data.

**Recurring tasks** complete atomically with a *deterministic* id for the next occurrence (`<root>-<nextDueMs>`). If two
devices complete the same task offline, both create the same next-occurrence id, so after sync there is exactly one.

## Data that is not synced through the engine

`preferences` (single document) and `reminders` still use Firestore directly; reminders move to the local store in M11.

## Free-tier impact

Reads: first install = one read per document; afterwards only changed documents (plus ≤ 2 s overlap). Search, lists, trash
and calendar read SQLite, so they cost **0** Firestore reads and work offline. Writes: one per changed record per sync
(coalesced). A poll with nothing changed is billed at the minimum of 1 read per collection query (5 per poll); at the 90 s
interval that is about 200 reads per hour of continuous use, against the free 50,000/day.

## Tests

* Jest (sql.js as SQLite stand-in + a fake server that enforces the rules’ behaviour, two simulated devices):
  `syncMerge` (17), `localRepos` (14), `syncEngine` (22) — offline create/edit coalescing, text/field/tag conflicts,
  trash-vs-edit, lost ack, backoff/give-up/retry, hung server, recurring-task double completion, delete ordering,
  re-create after remote delete, full-resync prune, stale-screen protection.
* On-device results: see `ANDROID_DEVICE_TEST_REPORT.md` (M10 section).

## Known limitations

* Last-writer-wins for non-text fields; no per-field history.
* SQLite is not encrypted (Android app sandbox only).
* Device clock skew can affect “most recent edit wins” for non-text ties.
* Reminders and preferences are not yet offline (M11 / later).

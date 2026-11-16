# System architecture

```
                         Android phone                                              Firebase (Spark plan)
 ┌──────────────────────────────────────────────────────────────────────┐        ┌─────────────────────────┐
 │  Screens / components (React Native Paper)                           │        │ Authentication          │
 │        │  hooks + zustand stores                                     │        │  email + password       │
 │        ▼                                                             │        ├─────────────────────────┤
 │  Services (notes, tasks, checklists, organisation, search, trash)    │        │ Cloud Firestore         │
 │        │                                                             │        │  users/{uid}/...        │
 │        ▼                                                             │        │  security rules +       │
 │  Local repositories ──► LocalStore (SQLite: entities, outbox, meta)  │        │  25 composite indexes   │
 │                              ▲            │                          │        └────────────▲────────────┘
 │             pull + merge     │            │ push (outbox)            │                     │
 │                              └── SyncEngine ◄─ runtime (when to sync)│◄────────────────────┘
 │                                                                      │   changes only, batched
 │  Reminders: planner ► Notifee scheduler ► Android alarms ► actions   │
 └──────────────────────────────────────────────────────────────────────┘
```

## Principles
1. **The phone is the source of truth.** Screens never wait for the network. Every write goes to SQLite first and into an **outbox**; a separate sync engine copies it to Firestore.
2. **The server is a dumb, strictly validated store.** There is no server code. `firestore.rules` accept only exact field sets, `updatedAt == request.time`, `version == previous + 1`, an unchanged `createdAt`, and permanent deletion only of items already in the trash. 30 rules tests prove this.
3. **No data is lost on conflict.** Every record carries a version. A conflict is merged field by field; text edited on both sides keeps the server text and saves the phone's text as a "(conflict copy)".
4. **Pure logic is separate and tested.** Recurrence, search, trash retention, merge, layout and reminder planning are plain functions with unit tests.
5. **Free-tier discipline.** No always-on listeners; changes-only pulls; batched, coalesced writes; reads for search, lists and trash come from SQLite and cost nothing. See `FIREBASE_FREE_TIER_GUIDE.md`.

## Data model (Firestore, mirrored 1:1 in SQLite)
`users/{uid}/notes | tasks | checklists | folders | categories` (all synced), `settings/preferences` and `reminders` (defined in the rules; reminders are derived from tasks, so the collection is unused).
Every document has `createdAt, updatedAt, version, isDeleted, deletedAt`. Soft delete first; permanent delete only from the trash. Details and index list: `FIRESTORE_DATABASE_DESIGN.md`.

## Sync in one paragraph
Push: coalesced outbox entries are sent in atomic batches of up to 100 (falling back to one by one), with `version = serverVersion + 1` and a server timestamp; lost acknowledgements, deleted-elsewhere records, and conflicts are detected by reading the server copy. Pull: documents with `updatedAt >= cursor - 2 s`, plus a full resync once a day (which also removes records deleted on another device). Retry: 5 s, 15 s, 1 min, 5 min, 15 min, 1 h; network errors never use up attempts. Triggers: start-up, network regained, app foreground, 1.5 s after a local change, every 90 s while open, and buttons in the sync dialog. Full description: `OFFLINE_SYNC_ARCHITECTURE.md`.

## Reminders
A reminder is the `reminderAt` of an open task. `src/reminders/plan.ts` decides what should be scheduled (open tasks, future time, soonest 60); `scheduler.ts` compares with the alarms Android already holds and only changes the difference, after every data change. Alarms are exact (`USE_EXACT_ALARM` / `SCHEDULE_EXACT_ALARM`), restored after a reboot by Notifee, and all cancelled on sign-out. The notification buttons run in a background JavaScript task that opens the local database, so *Mark done* works with the app closed.

## Security and privacy
* Data is private to the signed-in user (rules check `request.auth.uid == uid`).
* Each account has its own SQLite file on the phone; sign-out cancels reminders.
* `google-services.json`, keystores and passwords are not in the repository (`.gitignore`).
* The SQLite file is not encrypted (protected by Android's app sandbox only); backups are disabled (`allowBackup=false`).

## Known limits
Non-text fields that conflict resolve by the most recent edit (server wins ties); device clock skew can affect that. Hard deletes made on another device are noticed at the next daily full resync. Two real devices at once have not been tested (only simulated).

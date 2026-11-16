# Firebase free-tier guide (Spark plan)

The app is designed to stay far below the free limits for personal use. **The figures below are estimates from the code's behaviour, not measurements
from the Firebase console** - check *Firestore > Usage* once after real use. Limits are those published for the Spark plan at the time of writing
(always confirm on the Firebase pricing page).

## Limits that matter (Firestore, per project)
| Resource | Spark free quota |
|---|---|
| Stored data | 1 GiB |
| Document reads | 50,000 per day |
| Document writes | 20,000 per day |
| Document deletes | 20,000 per day |
| Network egress | 10 GiB per month |
Authentication with email + password has no per-user charge on Spark. When a daily quota runs out, Firestore requests fail until the next day (the app keeps working from its local copy and retries later); nothing is billed because billing is not enabled.

## How the app uses it
| Activity | Firestore cost |
|---|---|
| Open a list, search, view trash, calendar, any screen | **0** (reads come from the phone's SQLite copy) |
| First sign-in on a phone | 1 read per existing document (e.g. 500 documents = 500 reads) |
| Sync poll while the app is open (every 90 s) | about 5 reads (one small query per collection, minimum 1 read each) = about 200 reads per hour of open app |
| Daily full resync (also removes things deleted elsewhere) | 1 read per document, once per 24 h |
| Create / edit a note, task, checklist, folder | 1 write per sync of that record; several edits before the sync are one write |
| Move to trash | 1 write |
| Permanent delete | 1 delete (plus 1 write if the server had not yet heard that the item was trashed) |
| Completing a recurring task | 2 writes (the task and its next occurrence) |
| Reminders, theme, sort, layout | 0 (stored on the phone) |

### Worked example (a heavy day)
80 edits, 20 new items, 10 permanent deletes, app open 10 hours, 300 documents in the account:
reads about 2,000 (polls) + 300 (full resync) = ~2,300 (**5%** of 50,000); writes about 100 + 20 = ~120 (**under 1%**); deletes 10.
A stress run of 300 notes created and permanently deleted (about 900 writes / deletes) was done during testing without problems.

## Built-in protections
* No real-time listeners: nothing reads continuously in the background; polling happens only while the app is in the foreground.
* The SDK's own cache is switched off and replaced by SQLite, so the app never pays twice to read the same data.
* Writes are coalesced (one outbox entry per record) and batched (up to 100 per request).
* Retries back off (5 s to 1 h) and give up after 8 refused attempts, so a bad record cannot loop forever; network errors do not burn attempts.
* Pages are bounded (100 documents per request); search is local and unlimited.

## If you ever get close to a limit
1. Open *Firestore > Usage* and see which of reads / writes is high.
2. Reads: lengthen `POLL_MS` in `src/sync/runtime.ts` (90 s), or turn the poll off (the app still syncs at start, on foreground, on network change and after each edit).
3. Writes: usually many accounts or a loop; check the sync dialog for items stuck "refused ... retrying".
4. Do **not** enable billing to "fix" it.

## Things that would break the free plan (and are not used)
Real-time listeners on large collections, Cloud Functions, Cloud Storage uploads, SMS sign-in, many users sharing one project.

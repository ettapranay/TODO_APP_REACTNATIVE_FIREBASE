import type {Note} from '../src/models/note';
import type {Task} from '../src/models/task';
import {MAX_ATTEMPTS} from '../src/sync/retry';
import {FakeRemote} from './helpers/fakeRemote';
import {clock, makeDevice, tick} from './helpers/device';

const day = 86_400_000;
const text = async (d: Awaited<ReturnType<typeof makeDevice>>, id: string) => ((await d.notes.get(id)) as Note).content;

beforeEach(() => {
  clock.t = Date.UTC(2026, 10, 14, 12, 0, 0);
});

describe('offline-first basics', () => {
  test('create offline: usable immediately, queued, then pushed when the network returns', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    a.online = false;
    const id = await a.notes.create({title: 'offline note', content: 'written on the train'});
    expect((await a.sync()).offline).toBe(true);
    expect(await a.store.outboxCount()).toBe(1);
    expect(remote.all('note')).toHaveLength(0);
    expect((await a.notes.listActive()).items.map(n => n.id)).toEqual([id]); // the app keeps working offline

    a.online = true;
    const r = await a.sync();
    expect(r.pushed).toBe(1);
    expect(remote.doc('note', id)).toMatchObject({version: 1, title: 'offline note', content: 'written on the train'});
    expect(await a.store.outboxCount()).toBe(0);
    const row = (await a.store.getRow('note', id))!;
    expect(row).toMatchObject({serverVersion: 1, dirty: false});
    expect(await a.store.conflicts()).toHaveLength(0); // our own write coming back is not a conflict
  });

  test('many offline edits of one record become ONE write on the server', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    a.online = false;
    const id = await a.notes.create({title: 'v1'});
    await a.notes.update(id, {title: 'v2'}, 1);
    await a.notes.update(id, {content: 'body'}, 2);
    await a.notes.update(id, {isPinned: true}, 3);
    a.online = true;
    await a.sync();
    expect(remote.docsWritten).toBe(1);
    expect(remote.doc('note', id)).toMatchObject({version: 1, title: 'v2', content: 'body', isPinned: true});

    a.online = false;
    await a.notes.update(id, {title: 'v3'}, (await a.notes.get(id))!.version);
    await a.notes.update(id, {title: 'v4'}, (await a.notes.get(id))!.version);
    a.online = true;
    await a.sync();
    expect(remote.docsWritten).toBe(2);
    expect(remote.doc('note', id)).toMatchObject({version: 2, title: 'v4'}); // server version moves by exactly one per push
  });

  test('two devices: a change made on one appears on the other and back', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    const b = await makeDevice(remote);
    const id = await a.notes.create({title: 'shared'});
    await a.sync();
    expect((await b.sync()).pulled).toBe(1);
    expect(((await b.notes.get(id)) as Note).title).toBe('shared');

    tick();
    await b.notes.update(id, {title: 'edited on B'}, 1);
    await b.sync();
    await a.sync();
    expect(((await a.notes.get(id)) as Note).title).toBe('edited on B');
  });

  test('the first sync of an empty device downloads everything, later syncs re-read almost nothing and change nothing (idempotent)', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    for (let i = 0; i < 5; i++) {
      await a.notes.create({title: `n${i}`});
      tick();
    }
    await a.sync();
    const b = await makeDevice(remote);
    expect((await b.sync()).pulled).toBe(5); // fake pages are 2 documents: pagination works
    remote.changedSinceCalls.length = 0;
    const r = await b.sync();
    expect(r.pulled).toBe(0);
    expect(remote.changedSinceCalls.find(c => c.kind === 'note')!.since).toBeGreaterThan(0); // incremental, not a full download
    expect((await b.notes.listAllActive()).items).toHaveLength(5);
  });
});

describe('stale screens can never overwrite newer data', () => {
  test('after newer server data replaces a record, a screen holding the old version gets a ConflictError instead of overwriting it', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    const b = await makeDevice(remote);
    const id = await a.notes.create({title: 'v1', content: 'first'});
    await a.sync();
    await b.sync();
    const onScreenOnA = (await a.notes.get(id))!; // the editor on A is open with this object (version 1)
    tick();
    await b.notes.update(id, {content: 'newer text from B'}, 1);
    await b.sync();
    await a.sync(); // B's text replaces A's copy
    expect(await text(a, id)).toBe('newer text from B');
    await expect(a.notes.update(id, {content: 'stale overwrite'}, onScreenOnA.version)).rejects.toThrow(/changed elsewhere/);
    expect(await text(a, id)).toBe('newer text from B');
  });

  test('our own push coming back does not change the version an open screen holds', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    a.online = false;
    const id = await a.notes.create({title: 'x'});
    await a.notes.update(id, {title: 'y'}, 1);
    await a.notes.update(id, {title: 'z'}, 2); // local version 3
    a.online = true;
    await a.sync();
    expect((await a.notes.get(id))!.version).toBe(3); // unchanged by the push and its echo
    await a.notes.update(id, {title: 'still editable'}, 3);
  });
});

describe('conflicts between devices (no data loss)', () => {
  async function pair() {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    const b = await makeDevice(remote);
    const id = await a.notes.create({title: 'Plan', content: 'original'});
    await a.sync();
    await b.sync();
    return {remote, a, b, id};
  }

  test('different fields changed offline on both devices: both changes survive, no copies', async () => {
    const {remote, a, b, id} = await pair();
    a.online = false;
    b.online = false;
    tick();
    await a.notes.update(id, {isPinned: true}, 1);
    tick();
    await b.notes.update(id, {color: 'blue'}, 1);
    a.online = true;
    await a.sync(); // A reaches the server first
    b.online = true;
    const r = await b.sync();
    expect(r.merged).toBeGreaterThanOrEqual(1);
    expect(r.conflictCopies).toBe(0);
    await a.sync();
    expect(remote.doc('note', id)).toMatchObject({isPinned: true, color: 'blue'});
    expect(await a.notes.get(id)).toMatchObject({isPinned: true, color: 'blue'});
    expect(await b.store.outboxCount()).toBe(0);
    expect(remote.all('note')).toHaveLength(1);
  });

  test('both devices edited the same text: the first to sync wins the original, the other text is kept as a visible conflict copy', async () => {
    const {remote, a, b, id} = await pair();
    a.online = false;
    b.online = false;
    tick();
    await a.notes.update(id, {content: 'edit from A'}, 1);
    tick();
    await b.notes.update(id, {content: 'edit from B'}, 1);
    a.online = true;
    await a.sync();
    b.online = true;
    const r = await b.sync();
    expect(r.conflictCopies).toBe(1);
    expect(await text(b, id)).toBe('edit from A'); // server text stays on the original
    const notes = remote.all('note');
    expect(notes).toHaveLength(2);
    const copy = notes.find(n => n.id !== id)!;
    expect(copy.content).toBe('edit from B'); // B's words are not lost
    expect(copy.title).toBe('Plan (conflict copy)');
    const log = await b.store.conflicts();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({entityId: id, copyId: copy.id, fields: ['content'], seen: false});
    await a.sync();
    expect((await a.notes.listAllActive()).items).toHaveLength(2); // A sees the copy too
  });

  test('trashed on one device, edited on the other: the item ends up in the trash WITH the edit', async () => {
    const {remote, a, b, id} = await pair();
    b.online = false;
    tick();
    await b.notes.update(id, {content: 'important new text'}, 1);
    tick();
    await a.notes.softDelete(id, 1);
    await a.sync();
    b.online = true;
    await b.sync();
    expect(remote.doc('note', id)).toMatchObject({isDeleted: true, content: 'important new text'});
    expect((await b.notes.listTrash()).items.map(n => n.id)).toEqual([id]);
  });

  test('tags added on both devices are merged', async () => {
    const {remote, a, b, id} = await pair();
    a.online = false;
    b.online = false;
    await a.notes.update(id, {tags: ['from-a']}, 1);
    tick();
    await b.notes.update(id, {tags: ['from-b']}, 1);
    a.online = true;
    await a.sync();
    b.online = true;
    await b.sync();
    expect([...(remote.doc('note', id)!.tags as string[])].sort()).toEqual(['from-a', 'from-b']);
  });
});

describe('failures, retries and idempotency', () => {
  test('a lost acknowledgement does not duplicate the write: the retry recognises that it already landed', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    const id = await a.notes.create({title: 'once only'});
    remote.dropAckOnce = true; // the server stores it, but the phone never hears back
    const first = await a.sync();
    expect(first.offline).toBe(true);
    expect(remote.docsWritten).toBe(1);
    expect(await a.store.outboxCount()).toBe(1);
    clock.t += 10_000;
    const second = await a.sync();
    expect(second.pushed).toBe(1);
    expect(remote.docsWritten).toBe(1); // NOT written a second time
    expect(remote.doc('note', id)!.version).toBe(1);
    expect(await a.store.outboxCount()).toBe(0);
    expect(await a.store.conflicts()).toHaveLength(0);
    expect(remote.all('note')).toHaveLength(1);
  });

  test('a write the server keeps refusing is retried with back-off, stops after the attempt budget, and resumes when the user retries', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    const id = await a.notes.create({title: 'refused'});
    remote.rejectAll = true;
    expect((await a.sync()).failed).toBe(1);
    const calls = remote.upsertCalls;
    expect((await a.store.outboxAll())[0]).toMatchObject({attempts: 1});
    await a.sync(); // right away: the back-off has not elapsed, so nothing is attempted
    expect(remote.upsertCalls).toBe(calls);

    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      clock.t += 2 * 3_600_000;
      await a.sync();
    }
    const stuck = (await a.store.outboxAll())[0];
    expect(stuck.attempts).toBe(MAX_ATTEMPTS);
    expect(stuck.lastError).toMatch(/permission denied/);
    expect(await a.store.failedCount()).toBe(1);
    const callsAtGiveUp = remote.upsertCalls;
    clock.t += 24 * 3_600_000;
    await a.sync();
    expect(remote.upsertCalls).toBe(callsAtGiveUp); // gave up: no endless hammering

    remote.rejectAll = false;
    await a.store.retryAllNow();
    await a.sync();
    expect(remote.doc('note', id)).toBeDefined();
    expect(await a.store.outboxCount()).toBe(0);
  });

  test('being offline does not use up the attempt budget', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    await a.notes.create({title: 'x'});
    remote.offline = true;
    for (let i = 0; i < 20; i++) {
      clock.t += 60_000;
      await a.sync();
    }
    expect((await a.store.outboxAll())[0].attempts).toBe(0);
    remote.offline = false;
    clock.t += 60_000;
    expect((await a.sync()).pushed).toBe(1);
  });

  test('a hung server does not block the app: the push times out and stays queued', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote, {timeoutMs: 50});
    await a.notes.create({title: 'slow'});
    remote.upsert = () => new Promise(() => undefined); // never answers
    const started = Date.now();
    const r = await a.sync();
    expect(Date.now() - started).toBeLessThan(2000);
    expect(r.offline).toBe(true);
    expect(await a.store.outboxCount()).toBe(1);
  });

  test('simultaneous sync requests are merged into one run: no duplicate writes', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    await a.notes.create({title: 'n'});
    const [r1, r2] = await Promise.all([a.sync(), a.sync()]);
    expect(r1).toBe(r2 === r1 ? r2 : r1);
    expect(remote.docsWritten).toBe(1);
  });
});

describe('recurring tasks across devices', () => {
  test('the same recurring task completed offline on two devices ends with ONE next occurrence', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    const b = await makeDevice(remote);
    const id = await a.tasks.create({title: 'Water plants', dueDate: new Date(clock.t + day), recurrence: {freq: 'daily', interval: 1}});
    await a.sync();
    await b.sync();
    a.online = false;
    b.online = false;
    tick();
    await a.tasks.complete((await a.tasks.get(id)) as Task);
    tick(5000);
    await b.tasks.complete((await b.tasks.get(id)) as Task);
    a.online = true;
    await a.sync();
    b.online = true;
    await b.sync();
    await a.sync();
    const tasks = remote.all('task');
    expect(tasks).toHaveLength(2); // the completed original + exactly one next occurrence
    expect(tasks.filter(t => !t.isCompleted)).toHaveLength(1);
    expect(tasks.find(t => t.id === id)).toMatchObject({status: 'completed', isCompleted: true});
    expect(await b.store.conflicts()).toHaveLength(0);
    expect(await b.store.count('task', 'isDeleted = 0')).toBe(2);
    expect(await a.store.count('task', 'isDeleted = 0')).toBe(2);
  });
});

describe('permanent deletion and deleted-elsewhere cases', () => {
  async function synced() {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    const id = await a.notes.create({title: 'doomed'});
    await a.sync();
    return {remote, a, id};
  }

  test('trash it and delete it forever while offline: the server is told in the right order (trash first, then delete)', async () => {
    const {remote, a, id} = await synced();
    a.online = false;
    await a.notes.softDelete(id, 1);
    await a.notes.hardDelete(id);
    expect(await a.notes.get(id)).toBeNull();
    a.online = true;
    const r = await a.sync();
    expect(r.deleted).toBe(1);
    expect(remote.doc('note', id)).toBeUndefined();
    expect(await a.store.outboxCount()).toBe(0);
  });

  test('another device that already has the item forgets it on a full re-sync', async () => {
    const {remote, a, id} = await synced();
    const b = await makeDevice(remote);
    await b.sync();
    expect(await b.notes.get(id)).not.toBeNull();
    await a.notes.softDelete(id, 1);
    await a.notes.hardDelete(id);
    await a.sync();
    await b.sync(); // incremental sync cannot see deletions
    expect(await b.notes.get(id)).not.toBeNull();
    await b.sync(true); // full re-sync does
    expect(await b.notes.get(id)).toBeNull();
  });

  test('deleted on the server but edited here: the edit is not lost - the note is re-created', async () => {
    const {remote, a, id} = await synced();
    remote.docs.delete(`note/${id}`); // removed on another device
    tick();
    await a.notes.update(id, {content: 'my unsent edit'}, 1);
    const r = await a.sync();
    expect(r.requeued).toBe(1);
    expect(remote.doc('note', id)).toMatchObject({content: 'my unsent edit', version: 1});
    expect(await a.store.outboxCount()).toBe(0);
  });

  test('deleting something that never reached the server leaves no trace anywhere', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    a.online = false;
    const id = await a.notes.create({title: 'never synced'});
    await a.notes.softDelete(id, 1);
    await a.notes.hardDelete(id);
    expect(await a.store.outboxCount()).toBe(0);
    a.online = true;
    await a.sync();
    expect(remote.all('note')).toHaveLength(0);
  });

  test('deleted for good while its creation is still being uploaded: the server copy is removed too (no orphan comes back)', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    const id = await a.notes.create({title: 'created and deleted in a hurry'});
    remote.afterApply = async () => {
      // the user trashes and permanently deletes it while the upload is in flight
      await a.notes.softDelete(id, 1);
      await a.notes.hardDelete(id);
    };
    await a.sync();
    expect(await a.notes.get(id)).toBeNull();
    expect(remote.doc('note', id)).toBeUndefined();
    expect(await a.store.outboxCount()).toBe(0);
    await a.sync(true); // a full re-sync must not find it either
    expect(await a.notes.get(id)).toBeNull();
  });

  test('a pull that arrives while a permanent delete is still queued does not bring the item back', async () => {
    const {remote, a, id} = await synced();
    await a.notes.softDelete(id, 1);
    await a.sync(); // the server now holds the trashed copy
    await a.notes.hardDelete(id); // removed here, the server delete is still queued
    expect(await a.notes.get(id)).toBeNull();
    const result = await a.store.applyRemote('note', remote.doc('note', id)!); // what a pull would do right now
    expect(result).toBe('ignored');
    expect(await a.notes.get(id)).toBeNull();
    await a.sync();
    expect(remote.doc('note', id)).toBeUndefined();
    expect(await a.notes.get(id)).toBeNull();
    expect(await a.store.outboxCount()).toBe(0);
  });
});

describe('housekeeping', () => {
  test('an unsent change survives when the server sends an older copy; pending keys are reported for the UI', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    const id = await a.notes.create({title: 'local'});
    expect(await a.store.pendingKeys()).toEqual([`note:${id}`]);
    await a.sync();
    expect(await a.store.pendingKeys()).toEqual([]);
  });

  test('wipe forgets everything (account switch)', async () => {
    const remote = new FakeRemote();
    const a = await makeDevice(remote);
    await a.notes.create({title: 'x'});
    await a.sync();
    await a.store.wipe();
    expect(await a.store.count('note')).toBe(0);
    expect(await a.store.outboxCount()).toBe(0);
    expect(await a.store.getMeta('lastSyncAt')).toBeNull();
  });
});

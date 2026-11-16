import {ConflictError, NotFoundError} from '../src/models/common';
import type {Task} from '../src/models/task';
import {LocalCategoriesRepository, LocalChecklistsRepository, LocalFoldersRepository, LocalNotesRepository, LocalTasksRepository} from '../src/repositories/local/localRepos';
import {LocalStore} from '../src/sync/localStore';
import {createTestDb} from './helpers/sqljsDb';

let clock = Date.UTC(2026, 10, 14, 12, 0, 0);
const now = () => clock;
const tick = (ms = 1000) => (clock += ms);

async function setup() {
  clock = Date.UTC(2026, 10, 14, 12, 0, 0);
  const db = await createTestDb();
  const store = new LocalStore(db, now);
  return {
    db,
    store,
    notes: new LocalNotesRepository(store, now),
    tasks: new LocalTasksRepository(store, now),
    lists: new LocalChecklistsRepository(store, now),
    folders: new LocalFoldersRepository(store, now),
    cats: new LocalCategoriesRepository(store, now),
  };
}

describe('notes (local)', () => {
  test('create, read back with real Dates, normalised tags, version 1; a push is queued', async () => {
    const {notes, store} = await setup();
    const id = await notes.create({title: 'Hello', content: 'World', tags: ['B', 'b', 'A']});
    const n = (await notes.get(id))!;
    expect(n).toMatchObject({id, title: 'Hello', content: 'World', version: 1, isDeleted: false, isPinned: false, tags: ['b', 'a']});
    expect(n.createdAt).toBeInstanceOf(Date);
    expect(n.createdAt.getTime()).toBe(clock);
    expect(await store.outboxCount()).toBe(1);
    expect(await store.isPending('note', id)).toBe(true);
  });

  test('the input validation of the payload builders also applies offline', async () => {
    const {notes} = await setup();
    await expect(notes.create({title: 'x'.repeat(301)})).rejects.toThrow(/too long/);
    await expect(notes.create({bogus: 1} as never)).rejects.toThrow(/unknown field/);
  });

  test('update bumps the version, keeps one queued push, and a stale version is a ConflictError', async () => {
    const {notes, store} = await setup();
    const id = await notes.create({title: 'a'});
    tick();
    await notes.update(id, {title: 'b'}, 1);
    await notes.update(id, {isPinned: true}, 2);
    const n = (await notes.get(id))!;
    expect(n).toMatchObject({title: 'b', isPinned: true, version: 3});
    expect(n.updatedAt.getTime()).toBe(clock);
    expect(await store.outboxCount()).toBe(1); // edits to the same record are coalesced into one queued push
    await expect(notes.update(id, {title: 'stale'}, 1)).rejects.toBeInstanceOf(ConflictError);
    await expect(notes.update('missing', {title: 'x'}, 1)).rejects.toBeInstanceOf(NotFoundError);
  });

  test('list queries: active excludes archived and trashed, pinned, archived, sorted by title ignoring case, paginated', async () => {
    const {notes} = await setup();
    const a = await notes.create({title: 'banana'});
    tick();
    const b = await notes.create({title: 'Apple', isPinned: true});
    tick();
    const c = await notes.create({title: 'cherry'});
    tick();
    const d = await notes.create({title: 'archived one', isArchived: true});
    tick();
    const e = await notes.create({title: 'trashed one'});
    await notes.softDelete(e, 1);

    expect((await notes.listActive('updatedAt')).items.map(n => n.id)).toEqual([c, b, a]); // newest first
    expect((await notes.listActive('title')).items.map(n => n.title)).toEqual(['Apple', 'banana', 'cherry']); // A-Z, case-insensitive
    expect((await notes.listActive('title', undefined, 'desc')).items.map(n => n.title)).toEqual(['cherry', 'banana', 'Apple']);
    expect((await notes.listPinned()).items.map(n => n.id)).toEqual([b]);
    expect((await notes.listArchived()).items.map(n => n.id)).toEqual([d]);
    expect((await notes.listTrash()).items.map(n => n.id)).toEqual([e]);
    expect((await notes.listAllActive()).items).toHaveLength(4); // archived included, trashed not

    const p1 = await notes.listActive('updatedAt', {pageSize: 2});
    expect(p1.items).toHaveLength(2);
    expect(p1.cursor).not.toBeNull();
    const p2 = await notes.listActive('updatedAt', {pageSize: 2, cursor: p1.cursor});
    expect(p2.items.map(n => n.id)).toEqual([a]);
    expect(p2.cursor).toBeNull();
  });

  test('trash: soft delete, restore, and permanent delete only from the trash', async () => {
    const {notes, store} = await setup();
    const id = await notes.create({title: 'x'});
    await expect(notes.hardDelete(id)).rejects.toThrow(/trash first/);
    await notes.softDelete(id, 1);
    expect((await notes.get(id))!.isDeleted).toBe(true);
    expect((await notes.get(id))!.deletedAt).toBeInstanceOf(Date);
    await notes.restore(id, 2);
    expect(await notes.get(id)).toMatchObject({isDeleted: false, deletedAt: null});
    await notes.softDelete(id, 3);
    await notes.hardDelete(id);
    expect(await notes.get(id)).toBeNull();
    expect(await store.outboxCount()).toBe(0); // it never reached the server, so there is nothing to delete there
  });

  test('expired trash is found by the retention cut-off', async () => {
    const {notes} = await setup();
    const old = await notes.create({title: 'old'});
    await notes.softDelete(old, 1);
    clock += 40 * 86_400_000;
    const fresh = await notes.create({title: 'fresh'});
    await notes.softDelete(fresh, 1);
    const cutoff = new Date(clock - 30 * 86_400_000);
    expect((await notes.listExpired(cutoff)).items.map(n => n.id)).toEqual([old]);
  });

  test('a failing step inside a transaction leaves nothing behind (atomic)', async () => {
    const {notes, store} = await setup();
    const id = await notes.create({title: 'keep'});
    await expect(
      store.tx(async s => {
        await s.saveLocal('note', {...(await s.get('note', id))!, title: 'changed in tx'});
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect((await notes.get(id))!.title).toBe('keep');
  });
});

describe('tasks (local)', () => {
  const day = 86_400_000;
  test('views: open (no-date first), due range, overdue, important, completed', async () => {
    const {tasks} = await setup();
    const noDate = await tasks.create({title: 'no date'});
    const today = await tasks.create({title: 'today', dueDate: new Date(clock + 3_600_000), priority: 'high'});
    const tomorrow = await tasks.create({title: 'tomorrow', dueDate: new Date(clock + day)});
    const late = await tasks.create({title: 'late', dueDate: new Date(clock - day), priority: 'urgent'});
    const done = await tasks.create({title: 'done', dueDate: new Date(clock - 2 * day)});
    await tasks.update(done, {status: 'completed'}, 1);

    expect((await tasks.listOpen()).items.map(t => t.id)).toEqual([noDate, late, today, tomorrow]);
    expect((await tasks.listDueBetween(new Date(clock), new Date(clock + day))).items.map(t => t.id)).toEqual([today]);
    expect((await tasks.listDueFrom(new Date(clock + 12 * 3_600_000))).items.map(t => t.id)).toEqual([tomorrow]);
    expect((await tasks.listOverdue(new Date(clock))).items.map(t => t.id)).toEqual([late]);
    expect((await tasks.listImportant()).items.map(t => t.id)).toEqual([late, today]);
    const completed = (await tasks.listCompleted()).items;
    expect(completed.map(t => t.id)).toEqual([done]);
    expect(completed[0]).toMatchObject({isCompleted: true, status: 'completed'});
    expect(completed[0].completedAt).toBeInstanceOf(Date);
  });

  test('completing a recurring task: ONE next occurrence, subtasks reset, and a repeated completion creates no duplicate', async () => {
    const {tasks, store} = await setup();
    const id = await tasks.create({title: 'Water plants', dueDate: new Date(clock + day), recurrence: {freq: 'daily', interval: 1}, subtasks: [{id: 's', title: 'fern', done: true}]});
    const t = (await tasks.get(id))! as Task;
    const nextId = await tasks.complete(t);
    expect(nextId).not.toBeNull();
    expect((await tasks.get(id))).toMatchObject({status: 'completed', isCompleted: true});
    const next = (await tasks.get(nextId!))!;
    expect(next).toMatchObject({status: 'pending', version: 1});
    expect(next.dueDate!.getTime()).toBeGreaterThan(t.dueDate!.getTime());
    expect(next.subtasks[0].done).toBe(false);

    await expect(tasks.complete(t)).rejects.toBeInstanceOf(ConflictError); // second tap with the old version
    expect(await store.count('task', 'isDeleted = 0')).toBe(2); // still only the original and ONE next occurrence
    expect(await store.outboxCount()).toBe(2);
  });

  test('completing a non-recurring task creates nothing new; reopening works', async () => {
    const {tasks, store} = await setup();
    const id = await tasks.create({title: 'one-off', dueDate: new Date(clock + day)});
    expect(await tasks.complete((await tasks.get(id))!)).toBeNull();
    expect(await store.count('task')).toBe(1);
    await tasks.reopen((await tasks.get(id))!);
    expect(await tasks.get(id)).toMatchObject({status: 'pending', isCompleted: false, completedAt: null});
  });
});

describe('folders and categories (local)', () => {
  test('deleting a folder keeps its notes, tasks and checklists (moved to "no folder") and trashes the folder - atomically', async () => {
    const {folders, notes, tasks, lists, store} = await setup();
    const f = await folders.create({name: 'Work', color: '#1E88E5'});
    const other = await folders.create({name: 'Other'});
    const n = await notes.create({title: 'in folder', folderId: f});
    const t = await tasks.create({title: 'task in folder', folderId: f});
    const c = await lists.create({title: 'list in folder', folderId: f});
    const keep = await notes.create({title: 'elsewhere', folderId: other});
    const trashedNote = await notes.create({title: 'already trashed', folderId: f});
    await notes.softDelete(trashedNote, 1);

    const moved = await folders.deleteSafely((await folders.get(f))!);
    expect(moved).toBe(3);
    expect((await notes.get(n))).toMatchObject({folderId: null, title: 'in folder', isDeleted: false});
    expect((await tasks.get(t))!.folderId).toBeNull();
    expect((await lists.get(c))!.folderId).toBeNull();
    expect((await notes.get(keep))!.folderId).toBe(other); // other folders untouched
    expect((await folders.get(f))!.isDeleted).toBe(true);
    expect((await folders.listAll()).items.map(x => x.id)).toEqual([other]);
    expect(await store.count('note', 'isDeleted = 0')).toBe(2);
  });

  test('a stale folder version aborts the whole delete: nothing is detached, nothing is trashed', async () => {
    const {folders, notes} = await setup();
    const f = await folders.create({name: 'Work'});
    const n = await notes.create({title: 'in folder', folderId: f});
    const stale = (await folders.get(f))!;
    await folders.update(f, {name: 'Renamed'}, 1); // folder is now version 2
    await expect(folders.deleteSafely(stale)).rejects.toBeInstanceOf(ConflictError);
    expect((await notes.get(n))!.folderId).toBe(f);
    expect((await folders.get(f))!.isDeleted).toBe(false);
  });

  test('categories: deleting detaches notes and tasks', async () => {
    const {cats, notes, tasks} = await setup();
    const k = await cats.create({name: 'Urgent'});
    const n = await notes.create({title: 'n', categoryId: k});
    const t = await tasks.create({title: 't', categoryId: k});
    expect(await cats.deleteSafely((await cats.get(k))!)).toBe(2);
    expect((await notes.get(n))!.categoryId).toBeNull();
    expect((await tasks.get(t))!.categoryId).toBeNull();
    expect((await cats.listAll()).items).toHaveLength(0);
  });

  test('folders and categories can be permanently deleted without visiting the trash', async () => {
    const {folders} = await setup();
    const f = await folders.create({name: 'x'});
    await folders.hardDelete(f);
    expect(await folders.get(f)).toBeNull();
  });
});

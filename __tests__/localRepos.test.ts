import {BlockedError, ConflictError, NotFoundError} from '../src/models/common';
import type {Task} from '../src/models/task';
import {
  LocalCategoriesRepository,
  LocalChecklistsRepository,
  LocalEventsRepository,
  LocalFoldersRepository,
  LocalGoalsRepository,
  LocalHabitsRepository,
  LocalNotesRepository,
  LocalProjectsRepository,
  LocalTasksRepository,
} from '../src/repositories/local/localRepos';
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
    habits: new LocalHabitsRepository(store, now),
    goals: new LocalGoalsRepository(store, now),
    projects: new LocalProjectsRepository(store, now),
    events: new LocalEventsRepository(store, now),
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

  test('completing a task is refused while a dependency is still open (BlockedError), unless forced', async () => {
    const {tasks} = await setup();
    const depId = await tasks.create({title: 'Write draft'});
    const id = await tasks.create({title: 'Publish', dependsOn: [depId]});
    const t = (await tasks.get(id))!;
    await expect(tasks.complete(t)).rejects.toBeInstanceOf(BlockedError);
    await expect(tasks.complete(t)).rejects.toThrow(/Write draft/);
    expect((await tasks.get(id))!.isCompleted).toBe(false);

    await tasks.complete(t, new Date(clock), {force: true});
    expect((await tasks.get(id))!.isCompleted).toBe(true);
  });

  test('completing a task is allowed once every dependency is completed', async () => {
    const {tasks} = await setup();
    const depId = await tasks.create({title: 'Write draft'});
    const id = await tasks.create({title: 'Publish', dependsOn: [depId]});
    await tasks.complete((await tasks.get(depId))!);
    expect(await tasks.complete((await tasks.get(id))!)).toBeNull();
    expect((await tasks.get(id))!.isCompleted).toBe(true);
  });

  test('listInProject filters by project (projectId is not an indexed column, so this is an in-memory filter)', async () => {
    const {tasks, projects} = await setup();
    const p = await projects.create({name: 'Launch'});
    const other = await projects.create({name: 'Other'});
    const a = await tasks.create({title: 'a', projectId: p});
    await tasks.create({title: 'b', projectId: other});
    const c = await tasks.create({title: 'c', projectId: p});
    expect((await tasks.listInProject(p)).map(t => t.id).sort()).toEqual([a, c].sort());
  });

  test('a task stored before projectId/dependsOn/boardColumn existed reads back with defaults, not undefined', async () => {
    const {store} = await setup();
    await store.insertLocal('task', {
      id: 'old', version: 1, createdAt: new Date(clock), updatedAt: new Date(clock), isDeleted: false, deletedAt: null,
      title: 'Legacy task', description: '', priority: 'medium', status: 'pending', isCompleted: false, startDate: null,
      dueDate: null, reminderAt: null, recurrence: null, folderId: null, categoryId: null, subtasks: [], completedAt: null,
      // projectId / dependsOn / boardColumn deliberately absent, as a pre-M2 record would be
        } as never);
    const old = (await store.get('task', 'old'))!;
    expect(old.projectId).toBeNull();
    expect(old.dependsOn).toEqual([]);
    expect(old.boardColumn).toBe('todo');
  });

  test('moveToColumn updates boardColumn and is version-checked', async () => {
    const {tasks} = await setup();
    const id = await tasks.create({title: 'a'});
    const t = (await tasks.get(id))!;
    expect(t.boardColumn).toBe('todo'); // default
    await tasks.moveToColumn(t, 'in_progress');
    expect((await tasks.get(id))!.boardColumn).toBe('in_progress');
    await expect(tasks.moveToColumn(t, 'review')).rejects.toBeInstanceOf(ConflictError); // t is now stale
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

describe('projects (local)', () => {
  test('deleting a project keeps its tasks (moved to "no project") and trashes the project - atomically', async () => {
    const {projects, tasks, store} = await setup();
    const p = await projects.create({name: 'Launch', color: '#1E88E5'});
    const other = await projects.create({name: 'Other'});
    const t = await tasks.create({title: 'in project', projectId: p});
    const keep = await tasks.create({title: 'elsewhere', projectId: other});

    const moved = await projects.deleteSafely((await projects.get(p))!);
    expect(moved).toBe(1);
    expect((await tasks.get(t))!.projectId).toBeNull();
    expect((await tasks.get(keep))!.projectId).toBe(other); // other projects untouched
    expect((await projects.get(p))!.isDeleted).toBe(true);
    expect((await projects.listAll()).items.map(x => x.id)).toEqual([other]);
    expect(await store.count('task', 'isDeleted = 0')).toBe(2);
  });

  test('a stale project version aborts the whole delete: nothing is detached, nothing is trashed', async () => {
    const {projects, tasks} = await setup();
    const p = await projects.create({name: 'Launch'});
    const t = await tasks.create({title: 'in project', projectId: p});
    const stale = (await projects.get(p))!;
    await projects.update(p, {name: 'Renamed'}, 1); // project is now version 2
    await expect(projects.deleteSafely(stale)).rejects.toBeInstanceOf(ConflictError);
    expect((await tasks.get(t))!.projectId).toBe(p);
    expect((await projects.get(p))!.isDeleted).toBe(false);
  });

  test('projects can be permanently deleted without visiting the trash', async () => {
    const {projects} = await setup();
    const p = await projects.create({name: 'x'});
    await projects.hardDelete(p);
    expect(await projects.get(p)).toBeNull();
  });
});

describe('events (local)', () => {
  test('create, read back with real Dates, version 1; a push is queued', async () => {
    const {events, store} = await setup();
    const start = new Date(now() + 3_600_000);
    const end = new Date(now() + 7_200_000);
    const id = await events.create({title: 'Standup', startAt: start, endAt: end, location: 'Room 1'});
    const e = (await events.get(id))!;
    expect(e.title).toBe('Standup');
    expect(e.startAt).toEqual(start);
    expect(e.endAt).toEqual(end);
    expect(e.allDay).toBe(false);
    expect(e.version).toBe(1);
    expect(await store.outboxCount()).toBe(1);
  });

  test('an end time before the start time is clamped to the start time on create and on update', async () => {
    const {events} = await setup();
    const start = new Date(now() + 3_600_000);
    const id = await events.create({title: 'x', startAt: start, endAt: new Date(start.getTime() - 1000)});
    expect((await events.get(id))!.endAt).toEqual(start);

    const start2 = new Date(now() + 10_000_000);
    await events.update(id, {startAt: start2, endAt: new Date(start2.getTime() - 1000)}, 1);
    expect((await events.get(id))!.endAt).toEqual(start2);
  });

  test('must be trashed before it can be hard-deleted', async () => {
    const {events} = await setup();
    const id = await events.create({title: 'x', startAt: new Date(now()), endAt: new Date(now() + 1000)});
    await expect(events.hardDelete(id)).rejects.toThrow(/trash/i);
    await events.softDelete(id, 1);
    await events.hardDelete(id);
    expect(await events.get(id)).toBeNull();
  });

  test('listEverything excludes deleted events', async () => {
    const {events} = await setup();
    const a = await events.create({title: 'a', startAt: new Date(now()), endAt: new Date(now() + 1000)});
    const b = await events.create({title: 'b', startAt: new Date(now()), endAt: new Date(now() + 1000)});
    await events.softDelete(b, 1);
    expect((await events.listEverything()).map(e => e.id)).toEqual([a]);
  });
});

describe('habits (local)', () => {
  test('create with defaults, update, trash and restore', async () => {
    const {habits, store} = await setup();
    const id = await habits.create({title: 'Drink water', frequency: 'daily'});
    const h = (await habits.get(id))!;
    expect(h).toMatchObject({title: 'Drink water', frequency: 'daily', isArchived: false, entries: [], version: 1});
    expect(await store.isPending('habit', id)).toBe(true);

    await habits.update(id, {description: 'Stay hydrated'}, 1);
    expect((await habits.get(id))!).toMatchObject({description: 'Stay hydrated', version: 2});

    await habits.softDelete(id, 2);
    expect((await habits.get(id))!.isDeleted).toBe(true);
    await habits.restore(id, 3);
    expect((await habits.get(id))!.isDeleted).toBe(false);
  });

  test('toggleEntry flips today, is version-checked, and listActive/listArchived split correctly', async () => {
    const {habits} = await setup();
    const id = await habits.create({title: 'Read'});
    let h = (await habits.get(id))!;
    await habits.toggleEntry(h, '2026-11-14');
    h = (await habits.get(id))!;
    expect(h.entries).toEqual([{date: '2026-11-14', done: true}]);
    expect(h.version).toBe(2);

    await habits.toggleEntry(h, '2026-11-14'); // flips back off
    expect((await habits.get(id))!.entries).toEqual([{date: '2026-11-14', done: false}]);

    const stale = {...h, version: 1};
    await expect(habits.toggleEntry(stale, '2026-11-14')).rejects.toBeInstanceOf(ConflictError);

    expect((await habits.listActive()).items.map(x => x.id)).toEqual([id]);
    await habits.update(id, {isArchived: true}, (await habits.get(id))!.version);
    expect((await habits.listActive()).items).toHaveLength(0);
    expect((await habits.listArchived()).items.map(x => x.id)).toEqual([id]);
  });
});

describe('goals (local)', () => {
  test('create with defaults, link/unlink tasks, trash and restore', async () => {
    const {goals, tasks, store} = await setup();
    const t1 = await tasks.create({title: 'Step 1'});
    const t2 = await tasks.create({title: 'Step 2'});
    const id = await goals.create({title: 'Learn TypeScript', progressMode: 'fromTasks'});
    const g = (await goals.get(id))!;
    expect(g).toMatchObject({title: 'Learn TypeScript', status: 'active', progressMode: 'fromTasks', linkedTaskIds: [], manualProgressPercent: 0});
    expect(await store.isPending('goal', id)).toBe(true);

    await goals.linkTask(g, t1);
    const g2 = (await goals.get(id))!;
    expect(g2.linkedTaskIds).toEqual([t1]);
    await goals.linkTask(g2, t1); // idempotent: linking the same task twice does not duplicate it
    expect((await goals.get(id))!.linkedTaskIds).toEqual([t1]);
    await goals.linkTask((await goals.get(id))!, t2);
    expect((await goals.get(id))!.linkedTaskIds).toEqual([t1, t2]);
    await goals.unlinkTask((await goals.get(id))!, t1);
    expect((await goals.get(id))!.linkedTaskIds).toEqual([t2]);

    const current = (await goals.get(id))!;
    await goals.softDelete(id, current.version);
    expect((await goals.get(id))!.isDeleted).toBe(true);
    await goals.restore(id, current.version + 1);
    expect((await goals.get(id))!.isDeleted).toBe(false);
  });

  test('listByStatus filters correctly', async () => {
    const {goals} = await setup();
    const active = await goals.create({title: 'Active goal'});
    const done = await goals.create({title: 'Done goal'});
    await goals.update(done, {status: 'completed'}, 1);
    expect((await goals.listByStatus('active')).items.map(x => x.id)).toEqual([active]);
    expect((await goals.listByStatus('completed')).items.map(x => x.id)).toEqual([done]);
  });
});

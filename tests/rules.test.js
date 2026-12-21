// Firestore security-rules tests. They use the app's real payload builders (src/repositories/payloads.ts), so what the app
// writes is exactly what gets verified against firestore.rules.
// Run: npx firebase-tools@13.35.1 emulators:exec --only firestore --project to-do-reactnative-project "npx jest -c tests/jest.rules.config.js"
const fs = require('fs');
const {initializeTestEnvironment, assertSucceeds, assertFails} = require('@firebase/rules-unit-testing');
const {doc, setDoc, getDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp} = require('firebase/firestore');
const P = require('../src/repositories/payloads');

const env = {serverTime: () => serverTimestamp(), toTimestamp: d => Timestamp.fromDate(d)};
let testEnv;
beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'to-do-reactnative-project',
    firestore: {rules: fs.readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8089},
  });
});
afterAll(() => testEnv.cleanup());
beforeEach(() => testEnv.clearFirestore());

const alice = () => testEnv.authenticatedContext('alice').firestore();
const bob = () => testEnv.authenticatedContext('bob').firestore();
const anon = () => testEnv.unauthenticatedContext().firestore();
const ref = (db, col, id = 'x1') => doc(db, `users/alice/${col}/${id}`);
const future = () => new Date(Date.now() + 3600_000);

describe('payload builders produce documents the rules accept (create, update, soft-delete, restore, hard-delete)', () => {
  const cases = {
    notes: {create: () => P.noteCreate({title: 'Hello', tags: ['A', 'a', 'b'], contentFormat: 'richtext', content: '{"v":1}'}, env), patch: () => P.noteUpdate({title: 'Edited', isPinned: true}, 1, env)},
    tasks: {
      create: () =>
        P.taskCreate(
          {title: 'T', dueDate: new Date('2030-01-01'), recurrence: {freq: 'weekly', interval: 2, byWeekday: [1, 3]}, subtasks: [{id: 's1', title: 'a', done: false}], dependsOn: ['t0'], boardColumn: 'in_progress'},
          env,
        ),
      patch: () => P.taskUpdate({status: 'completed'}, 1, env),
    },
    checklists: {create: () => P.checklistCreate({title: 'Shop', items: [{id: 'i1', text: 'Milk', done: false, order: 0}]}, env), patch: () => P.checklistUpdate({moveCompleted: true}, 1, env)},
    folders: {create: () => P.folderCreate({name: 'Work', color: '#112233'}, env), patch: () => P.folderUpdate({name: 'Work 2'}, 1, env)},
    categories: {create: () => P.categoryCreate({name: 'Urgent'}, env), patch: () => P.categoryUpdate({name: 'Urgent 2'}, 1, env)},
    reminders: {create: () => P.reminderCreate({targetType: 'task', targetId: 't1', remindAt: future()}, env), patch: () => P.reminderUpdate({isActive: false}, 1, env)},
    habits: {create: () => P.habitCreate({title: 'Drink water', frequency: 'weekly', byWeekday: [1, 3]}, env), patch: () => P.habitUpdate({entries: [{date: '2026-11-14', done: true}]}, 1, env)},
    goals: {create: () => P.goalCreate({title: 'Learn TypeScript', progressMode: 'fromTasks', linkedTaskIds: ['t1']}, env), patch: () => P.goalUpdate({manualProgressPercent: 40}, 1, env)},
    projects: {create: () => P.projectCreate({name: 'Launch', color: '#112233'}, env), patch: () => P.projectUpdate({name: 'Launch 2'}, 1, env)},
    events: {
      create: () => P.eventCreate({title: 'Standup', startAt: new Date('2030-01-01T09:00:00Z'), endAt: new Date('2030-01-01T09:30:00Z'), location: 'Room 1', recurrence: {freq: 'weekly', interval: 1, byWeekday: [1]}}, env),
      patch: () => P.eventUpdate({location: 'Room 2'}, 1, env),
    },
  };
  for (const [col, c] of Object.entries(cases)) {
    test(col, async () => {
      const db = alice();
      await assertSucceeds(setDoc(ref(db, col), c.create()));
      await assertSucceeds(getDoc(ref(db, col)));
      await assertSucceeds(updateDoc(ref(db, col), c.patch()));
      await assertSucceeds(updateDoc(ref(db, col), P.softDeletePayload(2, env)));
      await assertSucceeds(updateDoc(ref(db, col), P.restorePayload(3, env)));
      if (['notes', 'tasks', 'checklists', 'habits', 'goals', 'events'].includes(col)) {
        await assertFails(deleteDoc(ref(db, col))); // must be in trash first
        await assertSucceeds(updateDoc(ref(db, col), P.softDeletePayload(4, env)));
      }
      await assertSucceeds(deleteDoc(ref(db, col)));
    });
  }
});

describe('ownership and authentication', () => {
  test('another user cannot read, create, update or delete', async () => {
    await assertSucceeds(setDoc(ref(alice(), 'notes'), P.noteCreate({title: 'secret'}, env)));
    await assertFails(getDoc(ref(bob(), 'notes')));
    await assertFails(setDoc(ref(bob(), 'notes', 'n2'), P.noteCreate({title: 'x'}, env)));
    await assertFails(updateDoc(ref(bob(), 'notes'), P.noteUpdate({title: 'hacked'}, 1, env)));
    await assertFails(deleteDoc(ref(bob(), 'notes')));
    await assertFails(setDoc(ref(bob(), 'tasks'), P.taskCreate({title: 'x'}, env)));
    await assertFails(setDoc(ref(bob(), 'folders'), P.folderCreate({name: 'x'}, env)));
    await assertFails(setDoc(ref(bob(), 'habits'), P.habitCreate({title: 'x'}, env)));
    await assertFails(setDoc(ref(bob(), 'goals'), P.goalCreate({title: 'x'}, env)));
    await assertFails(setDoc(ref(bob(), 'projects'), P.projectCreate({name: 'x'}, env)));
    await assertFails(setDoc(ref(bob(), 'events'), P.eventCreate({title: 'x', startAt: future(), endAt: future()}, env)));
  });
  test('signed-out users have no access', async () => {
    await assertFails(getDoc(ref(anon(), 'notes')));
    await assertFails(setDoc(ref(anon(), 'notes'), P.noteCreate({title: 'x'}, env)));
  });
  test('paths outside users/{uid} are closed', async () => {
    await assertFails(setDoc(doc(alice(), 'public/x'), {a: 1}));
    await assertFails(setDoc(doc(alice(), 'users/alice/unknown/x'), {a: 1}));
  });
});

describe('integrity rules', () => {
  const baseNote = () => P.noteCreate({title: 'n'}, env);

  test('stale update (wrong version) is rejected - concurrent edit protection', async () => {
    await setDoc(ref(alice(), 'notes'), baseNote());
    await assertSucceeds(updateDoc(ref(alice(), 'notes'), P.noteUpdate({title: 'device A'}, 1, env)));
    await assertFails(updateDoc(ref(alice(), 'notes'), P.noteUpdate({title: 'device B (stale)'}, 1, env)));
    await assertSucceeds(updateDoc(ref(alice(), 'notes'), P.noteUpdate({title: 'device B (rebased)'}, 2, env)));
  });
  test('version must be 1 on create', async () => {
    await assertFails(setDoc(ref(alice(), 'notes'), {...baseNote(), version: 5}));
  });
  test('createdAt is immutable and cannot be in the future', async () => {
    await assertFails(setDoc(ref(alice(), 'notes'), {...baseNote(), createdAt: Timestamp.fromDate(future())}));
    await assertSucceeds(setDoc(ref(alice(), 'notes'), P.noteCreate({title: 'offline'}, env, {createdAt: new Date('2024-01-01')})));
    await assertFails(updateDoc(ref(alice(), 'notes'), {...P.noteUpdate({title: 'x'}, 1, env), createdAt: serverTimestamp()}));
  });
  test('updatedAt must be the server time', async () => {
    await assertFails(setDoc(ref(alice(), 'notes'), {...baseNote(), updatedAt: Timestamp.fromDate(new Date('2020-01-01'))}));
  });
  test('unknown fields rejected (create and update)', async () => {
    await assertFails(setDoc(ref(alice(), 'notes'), {...baseNote(), evil: 1}));
    await setDoc(ref(alice(), 'notes'), baseNote());
    await assertFails(updateDoc(ref(alice(), 'notes'), {...P.noteUpdate({title: 'x'}, 1, env), evil: 1}));
  });
  test('wrong types, oversize values and bad enums rejected', async () => {
    const n = baseNote();
    await assertFails(setDoc(ref(alice(), 'notes'), {...n, title: 5}));
    await assertFails(setDoc(ref(alice(), 'notes'), {...n, title: 'x'.repeat(301)}));
    await assertFails(setDoc(ref(alice(), 'notes'), {...n, contentFormat: 'html'}));
    await assertFails(setDoc(ref(alice(), 'notes'), {...n, tags: new Array(51).fill('t')}));
    await assertFails(setDoc(ref(alice(), 'notes'), {...n, isPinned: 'yes'}));
    const t = P.taskCreate({title: 't'}, env);
    await assertFails(setDoc(ref(alice(), 'tasks'), {...t, status: 'bogus'}));
    await assertFails(setDoc(ref(alice(), 'tasks'), {...t, priority: 'critical'}));
    await assertFails(setDoc(ref(alice(), 'tasks'), {...t, isCompleted: true})); // must match status
    await assertFails(setDoc(ref(alice(), 'tasks'), {...t, recurrence: {freq: 'hourly', interval: 1}}));
    await assertFails(setDoc(ref(alice(), 'tasks'), {...t, recurrence: {freq: 'daily', interval: 0}}));
    await assertFails(setDoc(ref(alice(), 'tasks'), {...t, boardColumn: 'done'}));
    await assertFails(setDoc(ref(alice(), 'tasks'), {...t, dependsOn: new Array(21).fill('x')}));
    await assertFails(setDoc(ref(alice(), 'checklists'), {...P.checklistCreate({}, env), items: new Array(501).fill({})}));
    const h = P.habitCreate({title: 'h'}, env);
    await assertFails(setDoc(ref(alice(), 'habits'), {...h, frequency: 'hourly'}));
    await assertFails(setDoc(ref(alice(), 'habits'), {...h, entries: new Array(401).fill({date: '2026-01-01', done: true})}));
    const g = P.goalCreate({title: 'g'}, env);
    await assertFails(setDoc(ref(alice(), 'goals'), {...g, status: 'bogus'}));
    await assertFails(setDoc(ref(alice(), 'goals'), {...g, progressMode: 'auto'}));
    await assertFails(setDoc(ref(alice(), 'goals'), {...g, manualProgressPercent: 150}));
    await assertFails(setDoc(ref(alice(), 'goals'), {...g, linkedTaskIds: new Array(201).fill('t')}));
    await assertFails(setDoc(ref(alice(), 'projects'), {...P.projectCreate({name: 'p'}, env), name: 5}));
    await assertFails(setDoc(ref(alice(), 'projects'), {...P.projectCreate({name: 'p'}, env), name: 'x'.repeat(101)}));
    const ev = P.eventCreate({title: 'e', startAt: future(), endAt: new Date(future().getTime() + 3600_000)}, env);
    await assertFails(setDoc(ref(alice(), 'events'), {...ev, endAt: Timestamp.fromDate(new Date(future().getTime() - 3600_000))})); // endAt before startAt
    await assertFails(setDoc(ref(alice(), 'events'), {...ev, allDay: 'yes'}));
    await assertFails(setDoc(ref(alice(), 'events'), {...ev, location: 'x'.repeat(101)}));
    await assertFails(setDoc(ref(alice(), 'events'), {...ev, recurrence: {freq: 'hourly', interval: 1}}));
  });
  test('missing required fields rejected', async () => {
    const {tags, ...withoutTags} = baseNote();
    await assertFails(setDoc(ref(alice(), 'notes'), withoutTags));
    await assertFails(setDoc(ref(alice(), 'folders'), {...P.folderCreate({name: 'ok'}, env), name: ''}));
    await assertFails(setDoc(ref(alice(), 'projects'), {...P.projectCreate({name: 'ok'}, env), name: ''}));
    const {startAt, ...withoutStartAt} = P.eventCreate({title: 'e', startAt: future(), endAt: future()}, env);
    await assertFails(setDoc(ref(alice(), 'events'), withoutStartAt));
  });
  test('builders reject invalid input before it reaches the network', () => {
    expect(() => P.noteCreate({title: 'x'.repeat(301)}, env)).toThrow();
    expect(() => P.noteCreate({bogus: 1}, env)).toThrow();
    expect(() => P.taskCreate({priority: 'nope'}, env)).toThrow();
    expect(() => P.folderCreate({name: '   '}, env)).toThrow();
    expect(() => P.noteUpdate({title: 'x'}, 0, env)).toThrow();
    expect(() => P.eventCreate({title: 'x'.repeat(301), startAt: future(), endAt: future()}, env)).toThrow();
  });
});

describe('recurring task completion (atomic batch: complete + create next occurrence)', () => {
  const {writeBatch} = require('firebase/firestore');
  const {planCompletion} = require('../src/utils/recurrence');
  const due = new Date(Date.now() + 86_400_000);
  const task = {id: 't1', title: 'Water plants', description: '', priority: 'high', startDate: null, dueDate: due, reminderAt: null, recurrence: {freq: 'daily', interval: 1}, folderId: null, categoryId: null, subtasks: [{id: 's', title: 'Fern', done: true}]};
  const seed = db => setDoc(ref(db, 'tasks', 't1'), P.taskCreate({title: task.title, priority: 'high', dueDate: due, recurrence: task.recurrence, subtasks: task.subtasks}, env));
  const completionBatch = (db, version = 1) => {
    const plan = planCompletion(task, new Date());
    const b = writeBatch(db);
    b.update(ref(db, 'tasks', 't1'), P.taskUpdate({status: 'completed'}, version, env));
    b.set(ref(db, 'tasks', plan.nextId), P.taskCreate(plan.next, env));
    return {b, plan};
  };

  test('completing creates the next occurrence and marks the original completed', async () => {
    const db = alice();
    await seed(db);
    const {b, plan} = completionBatch(db);
    await assertSucceeds(b.commit());
    const done = (await getDoc(ref(db, 'tasks', 't1'))).data();
    expect(done.status).toBe('completed');
    expect(done.isCompleted).toBe(true);
    const next = (await getDoc(ref(db, 'tasks', plan.nextId))).data();
    expect(next.status).toBe('pending');
    expect(next.version).toBe(1);
    expect(next.subtasks[0].done).toBe(false);
  });

  test('completing the same task a second time is rejected: no duplicate occurrence', async () => {
    const db = alice();
    await seed(db);
    await assertSucceeds(completionBatch(db).b.commit());
    await assertFails(completionBatch(db).b.commit()); // same version again (double tap / retry / second device)
  });

  test('a stale completion fails as a whole - the next occurrence is not created either', async () => {
    const db = alice();
    await seed(db);
    await assertSucceeds(updateDoc(ref(db, 'tasks', 't1'), P.taskUpdate({title: 'edited elsewhere'}, 1, env))); // version is now 2
    const {b, plan} = completionBatch(db, 1);
    await assertFails(b.commit());
    expect((await getDoc(ref(db, 'tasks', plan.nextId))).exists()).toBe(false);
  });

  test('another user cannot complete or spawn tasks in this account', async () => {
    await seed(alice());
    const {b} = completionBatch(bob());
    await assertFails(b.commit());
  });
});

describe('detaching items from a folder (multi-document batch used by safe folder delete)', () => {
  const {writeBatch} = require('firebase/firestore');
  const seed = async db => {
    await setDoc(ref(db, 'notes', 'n1'), P.noteCreate({title: 'a', folderId: 'f1'}, env));
    await setDoc(ref(db, 'tasks', 't1'), P.taskCreate({title: 'b', folderId: 'f1'}, env));
    await setDoc(ref(db, 'checklists', 'c1'), P.checklistCreate({title: 'c', folderId: 'f1'}, env));
  };
  const detachBatch = (db, versions = {n: 1, t: 1, c: 1}) => {
    const b = writeBatch(db);
    b.update(ref(db, 'notes', 'n1'), P.noteUpdate({folderId: null}, versions.n, env));
    b.update(ref(db, 'tasks', 't1'), P.taskUpdate({folderId: null}, versions.t, env));
    b.update(ref(db, 'checklists', 'c1'), P.checklistUpdate({folderId: null}, versions.c, env));
    return b;
  };

  test('detaches a note, a task and a checklist in one batch; content is untouched', async () => {
    const db = alice();
    await seed(db);
    await assertSucceeds(detachBatch(db).commit());
    const n = (await getDoc(ref(db, 'notes', 'n1'))).data();
    expect(n.folderId).toBeNull();
    expect(n.title).toBe('a');
    expect(n.version).toBe(2);
    expect((await getDoc(ref(db, 'tasks', 't1'))).data().folderId).toBeNull();
    expect((await getDoc(ref(db, 'checklists', 'c1'))).data().folderId).toBeNull();
  });

  test('if any item changed meanwhile the whole batch is refused and nothing is detached', async () => {
    const db = alice();
    await seed(db);
    await assertSucceeds(updateDoc(ref(db, 'tasks', 't1'), P.taskUpdate({title: 'edited elsewhere'}, 1, env))); // task now v2
    await assertFails(detachBatch(db, {n: 1, t: 1, c: 1}).commit());
    expect((await getDoc(ref(db, 'notes', 'n1'))).data().folderId).toBe('f1'); // note NOT detached
    expect((await getDoc(ref(db, 'checklists', 'c1'))).data().folderId).toBe('f1');
  });

  test('another user cannot detach items', async () => {
    await seed(alice());
    await assertFails(detachBatch(bob()).commit());
  });
});

describe('detaching tasks from a project (multi-document batch used by safe project delete)', () => {
  const {writeBatch} = require('firebase/firestore');
  const seed = async db => {
    await setDoc(ref(db, 'tasks', 't1'), P.taskCreate({title: 'b', projectId: 'p1'}, env));
  };
  const detachBatch = (db, version = 1) => {
    const b = writeBatch(db);
    b.update(ref(db, 'tasks', 't1'), P.taskUpdate({projectId: null}, version, env));
    return b;
  };

  test('detaches a task from the project; content is untouched', async () => {
    const db = alice();
    await seed(db);
    await assertSucceeds(detachBatch(db).commit());
    const t = (await getDoc(ref(db, 'tasks', 't1'))).data();
    expect(t.projectId).toBeNull();
    expect(t.title).toBe('b');
    expect(t.version).toBe(2);
  });

  test('if the task changed meanwhile the batch is refused and nothing is detached', async () => {
    const db = alice();
    await seed(db);
    await assertSucceeds(updateDoc(ref(db, 'tasks', 't1'), P.taskUpdate({title: 'edited elsewhere'}, 1, env))); // task now v2
    await assertFails(detachBatch(db, 1).commit());
    expect((await getDoc(ref(db, 'tasks', 't1'))).data().projectId).toBe('p1');
  });

  test('another user cannot detach tasks', async () => {
    await seed(alice());
    await assertFails(detachBatch(bob()).commit());
  });
});

describe('trash: restore and permanent deletion (single and batched, as used by Empty trash and the automatic cleanup)', () => {
  const {writeBatch} = require('firebase/firestore');
  const trashed = async (db, col, id, create) => {
    await setDoc(ref(db, col, id), create());
    await updateDoc(ref(db, col, id), P.softDeletePayload(1, env)); // now version 2, isDeleted true
  };
  const seedTrash = async db => {
    await trashed(db, 'notes', 'n1', () => P.noteCreate({title: 'n'}, env));
    await trashed(db, 'tasks', 't1', () => P.taskCreate({title: 't'}, env));
    await trashed(db, 'checklists', 'c1', () => P.checklistCreate({title: 'c'}, env));
    await trashed(db, 'folders', 'f1', () => P.folderCreate({name: 'f'}, env));
    await trashed(db, 'categories', 'k1', () => P.categoryCreate({name: 'k'}, env));
  };

  test('every kind of trashed item can be restored with the version it was trashed at', async () => {
    const db = alice();
    await seedTrash(db);
    for (const [col, id] of [['notes', 'n1'], ['tasks', 't1'], ['checklists', 'c1'], ['folders', 'f1'], ['categories', 'k1']]) {
      await assertSucceeds(updateDoc(ref(db, col, id), P.restorePayload(2, env)));
      expect((await getDoc(ref(db, col, id))).data().isDeleted).toBe(false);
    }
  });

  test('a batch can permanently delete trashed items of all five kinds at once', async () => {
    const db = alice();
    await seedTrash(db);
    const b = writeBatch(db);
    for (const [col, id] of [['notes', 'n1'], ['tasks', 't1'], ['checklists', 'c1'], ['folders', 'f1'], ['categories', 'k1']]) b.delete(ref(db, col, id));
    await assertSucceeds(b.commit());
    expect((await getDoc(ref(db, 'notes', 'n1'))).exists()).toBe(false);
    expect((await getDoc(ref(db, 'categories', 'k1'))).exists()).toBe(false);
  });

  test('a batch that includes a LIVE note, task or checklist is refused as a whole: nothing is deleted', async () => {
    const db = alice();
    await seedTrash(db);
    await setDoc(ref(db, 'notes', 'live'), P.noteCreate({title: 'keep me'}, env));
    const b = writeBatch(db);
    b.delete(ref(db, 'notes', 'n1')); // trashed
    b.delete(ref(db, 'notes', 'live')); // NOT trashed
    await assertFails(b.commit());
    expect((await getDoc(ref(db, 'notes', 'n1'))).exists()).toBe(true); // the trashed one survived too (atomic)
    expect((await getDoc(ref(db, 'notes', 'live'))).exists()).toBe(true);
  });

  test("another user cannot restore or delete this user's trash", async () => {
    await seedTrash(alice());
    await assertFails(updateDoc(ref(bob(), 'notes', 'n1'), P.restorePayload(2, env)));
    await assertFails(deleteDoc(ref(bob(), 'notes', 'n1')));
  });
});

describe('profile and preferences', () => {
  test('profile doc: owner create/update ok, foreign write and bad keys rejected', async () => {
    const p = doc(alice(), 'users/alice');
    await assertSucceeds(setDoc(p, {displayName: 'A', email: 'a@x.com', createdAt: serverTimestamp(), updatedAt: serverTimestamp()}));
    await assertSucceeds(setDoc(p, {displayName: 'B', updatedAt: serverTimestamp()}, {merge: true}));
    await assertFails(setDoc(p, {isAdmin: true, updatedAt: serverTimestamp()}, {merge: true}));
    await assertFails(setDoc(doc(bob(), 'users/alice'), {displayName: 'x', email: 'x', createdAt: serverTimestamp(), updatedAt: serverTimestamp()}));
    await assertFails(deleteDoc(p));
  });
  test('preferences validated', async () => {
    const p = doc(alice(), 'users/alice/settings/preferences');
    await assertSucceeds(setDoc(p, P.preferencesPayload({defaultSort: 'title', trashRetentionDays: 14}, env), {merge: true}));
    await assertFails(setDoc(p, {trashRetentionDays: 9999, updatedAt: serverTimestamp()}, {merge: true}));
    await assertFails(setDoc(doc(alice(), 'users/alice/settings/other'), {a: 1}));
  });
});

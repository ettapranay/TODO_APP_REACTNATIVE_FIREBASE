import {parse, remoteFieldsOf, sameValue, stringify, type Entity} from '../src/sync/kinds';
import {mergeTags, mergeThreeWay} from '../src/sync/merge';
import {isTransient, MAX_ATTEMPTS, nextRetryAt, retryDelayMs} from '../src/sync/retry';

const t = (ms: number) => new Date(ms);
const note = (o: Partial<Entity> = {}): Entity => ({
  id: 'n1', version: 1, createdAt: t(1000), updatedAt: t(1000), isDeleted: false, deletedAt: null,
  title: 'Title', content: 'Body', contentFormat: 'plain', color: 'default', isPinned: false, isArchived: false, folderId: null, categoryId: null, tags: [], ...o,
});
const task = (o: Partial<Entity> = {}): Entity => ({
  id: 't1', version: 1, createdAt: t(1000), updatedAt: t(1000), isDeleted: false, deletedAt: null,
  title: 'Task', description: '', priority: 'medium', status: 'pending', isCompleted: false, startDate: null, dueDate: null, reminderAt: null, recurrence: null, folderId: null, categoryId: null, subtasks: [], completedAt: null, ...o,
});

describe('serialisation', () => {
  test('dates survive a JSON round trip exactly, including nested ones', () => {
    const e = task({dueDate: t(5000), recurrence: {freq: 'daily', interval: 1, until: t(9000)}});
    const back = parse<Entity>(stringify(e));
    expect(back.dueDate).toEqual(t(5000));
    expect((back.recurrence as {until: Date}).until).toBeInstanceOf(Date);
    expect(sameValue(back, e)).toBe(true);
  });
  test('a plain object that merely looks like a date marker is left alone', () => {
    expect(parse('{"a":{"$d":1,"x":2}}')).toEqual({a: {$d: 1, x: 2}});
  });
  test('only the rule-approved fields are sent to the server', () => {
    const f = remoteFieldsOf('note', {...note(), id: 'n1', serverOnlyJunk: 1, deviceLocal: true});
    expect(Object.keys(f)).not.toContain('id');
    expect(Object.keys(f)).not.toContain('serverOnlyJunk');
    expect(Object.keys(f)).toContain('tags');
  });
});

describe('three-way merge', () => {
  const base = note();

  test('different fields changed on each side: both changes are kept, nothing is lost', () => {
    const local = note({isPinned: true, updatedAt: t(2000)});
    const remote = note({color: 'blue', version: 2, updatedAt: t(3000)});
    const r = mergeThreeWay('note', base, local, remote);
    expect(r.textConflict).toBe(false);
    expect(r.merged).toMatchObject({isPinned: true, color: 'blue', title: 'Title'});
    expect(r.merged.version).toBe(2);
  });

  test('only the server changed the text: the server text is taken', () => {
    const r = mergeThreeWay('note', base, note(), note({title: 'Server title', version: 2}));
    expect(r.merged.title).toBe('Server title');
    expect(r.textConflict).toBe(false);
  });

  test('only this device changed the text: the local text is kept', () => {
    const r = mergeThreeWay('note', base, note({content: 'my offline edit'}), note({version: 2, color: 'red'}));
    expect(r.merged.content).toBe('my offline edit');
    expect(r.merged.color).toBe('red');
    expect(r.textConflict).toBe(false);
  });

  test('both devices edited the same text differently: server text stays and the caller is told to save a copy of the local text', () => {
    const r = mergeThreeWay('note', base, note({content: 'phone edit'}), note({content: 'tablet edit', version: 2}));
    expect(r.textConflict).toBe(true);
    expect(r.conflictFields).toEqual(['content']);
    expect(r.merged.content).toBe('tablet edit');
  });

  test('both devices made the same change: no conflict', () => {
    const r = mergeThreeWay('note', base, note({title: 'Same'}), note({title: 'Same', version: 2}));
    expect(r.textConflict).toBe(false);
    expect(r.merged.title).toBe('Same');
  });

  test('both changed a non-text field: the most recent edit wins, ties go to the server', () => {
    const newerLocal = mergeThreeWay('note', base, note({color: 'red', updatedAt: t(5000)}), note({color: 'blue', version: 2, updatedAt: t(3000)}));
    expect(newerLocal.merged.color).toBe('red');
    const newerRemote = mergeThreeWay('note', base, note({color: 'red', updatedAt: t(3000)}), note({color: 'blue', version: 2, updatedAt: t(5000)}));
    expect(newerRemote.merged.color).toBe('blue');
    const tie = mergeThreeWay('note', base, note({color: 'red', updatedAt: t(4000)}), note({color: 'blue', version: 2, updatedAt: t(4000)}));
    expect(tie.merged.color).toBe('blue');
  });

  test('tags are merged as a set: additions from both sides survive, removals are respected', () => {
    expect(mergeTags(['a', 'b'], ['a', 'b', 'x'], ['a', 'b', 'y']).sort()).toEqual(['a', 'b', 'x', 'y']);
    expect(mergeTags(['a', 'b'], ['a'], ['a', 'b', 'y']).sort()).toEqual(['a', 'y']); // local removed b, server added y
    expect(mergeTags(undefined, ['x'], ['y']).sort()).toEqual(['x', 'y']); // no base: union
    const r = mergeThreeWay('note', note({tags: ['a']}), note({tags: ['a', 'local']}), note({tags: ['a', 'remote'], version: 2}));
    expect((r.merged.tags as string[]).sort()).toEqual(['a', 'local', 'remote']);
  });

  test('trashed on the server, edited here: the item ends up in the trash WITH the local edit (nothing lost, still restorable)', () => {
    const local = note({content: 'precious edit'});
    const remote = note({isDeleted: true, deletedAt: t(3000), version: 2});
    const r = mergeThreeWay('note', base, local, remote);
    expect(r.merged.isDeleted).toBe(true);
    expect(r.merged.deletedAt).toEqual(t(3000));
    expect(r.merged.content).toBe('precious edit');
  });

  test('restored here, still trashed on the server before: local restore wins and deletedAt is cleared', () => {
    const trashedBase = note({isDeleted: true, deletedAt: t(2000)});
    const r = mergeThreeWay('note', trashedBase, note({isDeleted: false, deletedAt: null}), trashedBase);
    expect(r.merged.isDeleted).toBe(false);
    expect(r.merged.deletedAt).toBeNull();
  });

  test('no base (created here, same id exists on the server): identical content merges cleanly, different text becomes a conflict', () => {
    expect(mergeThreeWay('note', null, note(), note({version: 1})).textConflict).toBe(false);
    expect(mergeThreeWay('note', null, note({title: 'mine'}), note({title: 'theirs'})).textConflict).toBe(true);
  });

  test('tasks: completion state stays consistent (status, isCompleted, completedAt)', () => {
    const baseT = task();
    const doneHere = task({status: 'completed', isCompleted: true, completedAt: t(2500)});
    const r = mergeThreeWay('task', baseT, doneHere, task({priority: 'high', version: 2}));
    expect(r.merged).toMatchObject({status: 'completed', isCompleted: true, priority: 'high'});
    expect(r.merged.completedAt).toEqual(t(2500));
    const reopened = mergeThreeWay('task', task({status: 'completed', isCompleted: true, completedAt: t(2000)}), task({status: 'pending', isCompleted: false, completedAt: null}), task({status: 'completed', isCompleted: true, completedAt: t(2000), version: 2}));
    expect(reopened.merged).toMatchObject({status: 'pending', isCompleted: false, completedAt: null});
  });

  test('the server stays the owner of identity fields', () => {
    const r = mergeThreeWay('note', base, note({createdAt: t(1)}), note({createdAt: t(1000), version: 4}));
    expect(r.merged.createdAt).toEqual(t(1000));
    expect(r.merged.version).toBe(4);
    expect(r.merged.id).toBe('n1');
  });
});

describe('retry policy', () => {
  test('exponential back-off that stops growing at one hour', () => {
    expect(retryDelayMs(1)).toBe(5_000);
    expect(retryDelayMs(2)).toBe(15_000);
    expect(retryDelayMs(3)).toBe(60_000);
    expect(retryDelayMs(6)).toBe(3_600_000);
    expect(retryDelayMs(50)).toBe(3_600_000);
    expect(retryDelayMs(0)).toBe(5_000);
    expect(nextRetryAt(1000, 1)).toBe(6000);
    expect(MAX_ATTEMPTS).toBeGreaterThan(5);
  });
  test('network problems are transient and do not burn attempts; rule rejections do', () => {
    expect(isTransient({code: 'firestore/unavailable'})).toBe(true);
    expect(isTransient({code: 'sync/timeout'})).toBe(true);
    expect(isTransient(new Error('Network request failed'))).toBe(true);
    expect(isTransient({code: 'firestore/permission-denied'})).toBe(false);
    expect(isTransient(new Error('Invalid data: title is too long'))).toBe(false);
  });
});

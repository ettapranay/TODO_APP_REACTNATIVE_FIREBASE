// Development-only: exercises the real repositories against the live Firestore project as the signed-in user.
// Cleans up everything it creates. Surfaced in Profile only when __DEV__ is true.

import {ConflictError} from '../models/common';
import {trashService} from '../services/trash/trashService';
import {
  remoteFoldersRepository as foldersRepository,
  remoteNotesRepository as notesRepository,
  preferencesRepository,
  remoteTasksRepository as tasksRepository,
  notesRepository as localNotes,
} from '../repositories';
import {syncRuntime} from '../sync/runtime';

export type StepResult = {name: string; ok: boolean; detail?: string};

export async function runFirestoreSelfTest(onStep: (r: StepResult) => void): Promise<boolean> {
  let allOk = true;
  const step = async (name: string, fn: () => Promise<string | void>) => {
    try {
      const detail = await fn();
      onStep({name, ok: true, detail: detail || undefined});
    } catch (e) {
      allOk = false;
      onStep({name, ok: false, detail: `${(e as {code?: string}).code ?? ''} ${(e as Error).message}`.trim()});
    }
  };
  const expect = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(msg);
  };

  let noteId = '';
  let taskId = '';
  let folderId = '';

  await step('create note', async () => {
    noteId = await notesRepository.create({title: 'Self-test note', content: 'hello', tags: ['Test', 'test']});
    const n = await notesRepository.get(noteId);
    expect(!!n && n.version === 1 && n.tags.length === 1 && n.createdAt instanceof Date, 'unexpected note');
  });
  await step('update note (version 1 -> 2)', async () => {
    await notesRepository.update(noteId, {title: 'Edited', isPinned: true}, 1);
    const n = await notesRepository.get(noteId);
    expect(n?.version === 2 && n.title === 'Edited' && n.isPinned, 'update not applied');
  });
  await step('stale update is rejected (ConflictError)', async () => {
    try {
      await notesRepository.update(noteId, {title: 'stale'}, 1);
    } catch (e) {
      expect(e instanceof ConflictError, `expected ConflictError, got ${(e as Error).name}`);
      return;
    }
    throw new Error('stale update was accepted');
  });
  await step('query: active + pinned lists', async () => {
    const active = await notesRepository.listActive('updatedAt', {pageSize: 5});
    const pinned = await notesRepository.listPinned({pageSize: 5});
    expect(active.items.some(n => n.id === noteId), 'note not in active list');
    expect(pinned.items.some(n => n.id === noteId), 'note not in pinned list');
  });
  await step('soft delete -> trash list', async () => {
    await notesRepository.softDelete(noteId, 2);
    const trash = await notesRepository.listTrash({pageSize: 5});
    expect(trash.items.some(n => n.id === noteId && n.isDeleted && n.deletedAt instanceof Date), 'note not in trash');
    const active = await notesRepository.listActive('updatedAt', {pageSize: 50});
    expect(!active.items.some(n => n.id === noteId), 'trashed note still active');
  });
  await step('restore note', async () => {
    await notesRepository.restore(noteId, 3);
    const n = await notesRepository.get(noteId);
    expect(n?.isDeleted === false && n.deletedAt === null && n.version === 4, 'restore failed');
  });
  await step('create folder, move note into it', async () => {
    folderId = await foldersRepository.create({name: 'Self-test folder', color: '#336699'});
    await notesRepository.update(noteId, {folderId}, 4);
    const r = await notesRepository.listByFolder(folderId);
    expect(r.items.length === 1, 'folder query failed');
  });
  await step('create + complete task (recurrence, subtasks)', async () => {
    taskId = await tasksRepository.create({
      title: 'Self-test task',
      dueDate: new Date(Date.now() + 86_400_000),
      recurrence: {freq: 'weekly', interval: 1, byWeekday: [1]},
      subtasks: [{id: 's1', title: 'one', done: false}],
    });
    await tasksRepository.update(taskId, {status: 'completed'}, 1);
    const t = await tasksRepository.get(taskId);
    expect(t?.isCompleted === true && t.completedAt instanceof Date && t.recurrence?.freq === 'weekly', 'task state wrong');
    const done = await tasksRepository.listCompleted({pageSize: 5});
    expect(done.items.some(x => x.id === taskId), 'task not in completed list');
  });
  await step('task due/overdue queries', async () => {
    await tasksRepository.update(taskId, {status: 'pending'}, 2);
    const soon = await tasksRepository.listDueBetween(new Date(), new Date(Date.now() + 2 * 86_400_000));
    expect(soon.items.some(x => x.id === taskId), 'task not in due range');
    await tasksRepository.listOverdue(new Date());
    await tasksRepository.listOpen({pageSize: 5});
  });
  await step('preferences save/load', async () => {
    await preferencesRepository.save({defaultSort: 'title', trashRetentionDays: 14});
    const p = await preferencesRepository.get();
    expect(p.defaultSort === 'title' && p.trashRetentionDays === 14, 'prefs mismatch');
    await preferencesRepository.save({defaultSort: 'updatedAt', trashRetentionDays: 30});
  });
  await step('hard delete requires trash first', async () => {
    // Use a fresh, definitely-live note so earlier steps cannot affect this check.
    const liveId = await notesRepository.create({title: 'Live note, must not be hard-deletable'});
    let threw = false;
    try {
      await notesRepository.hardDelete(liveId);
    } catch {
      threw = true;
    }
    const still = await notesRepository.get(liveId);
    // clean up regardless of outcome
    if (still) {
      await notesRepository.softDelete(liveId, still.version);
      await notesRepository.hardDelete(liveId);
    }
    expect(threw && !!still, `live note hard delete: threw=${threw}, stillExists=${!!still}`);
    return 'blocked by rules';
  });
  await step('auto-purge: expired trash is removed, recent trash is kept', async () => {
    // Runs on the LOCAL database (that is where the app's trash lives now); the deletions then sync to the server.
    const oldId = await localNotes.create({title: 'self-test old trashed note'});
    const newId = await localNotes.create({title: 'self-test new trashed note'});
    await localNotes.softDelete(oldId, 1);
    await localNotes.softDelete(newId, 1);
    // Age the first one: pretend it was deleted 40 days ago.
    const aged = (await localNotes.get(oldId))!;
    await syncRuntime.localStore().saveLocal('note', {...aged, deletedAt: new Date(Date.now() - 40 * 86_400_000), version: aged.version + 1} as never);
    const purged = await trashService.purgeExpired(30);
    expect(purged >= 1, `expected at least 1 purged item, got ${purged}`);
    expect((await localNotes.get(oldId)) === null, 'expired note was not purged');
    const fresh = await localNotes.get(newId);
    expect(!!fresh && fresh.isDeleted, 'recently trashed note must be kept');
    await localNotes.hardDelete(newId);
    await syncRuntime.syncNow(); // push the deletions so nothing is left on the server
    return `purged ${purged}`;
  });
  await step('sync: local create reaches Firestore, local delete removes it', async () => {
    const id = await localNotes.create({title: 'self-test synced note'});
    expect((await syncRuntime.syncNow())?.error == null, 'sync reported an error');
    const remote = await notesRepository.get(id);
    expect(!!remote && remote.title === 'self-test synced note', 'note did not reach Firestore');
    const local = await localNotes.get(id);
    await localNotes.softDelete(id, local!.version);
    await syncRuntime.syncNow();
    const trashed = await notesRepository.get(id);
    expect(!!trashed && trashed.isDeleted, 'trash state did not sync');
    const t = await localNotes.get(id);
    await localNotes.hardDelete(id);
    expect(!!t, 'local note vanished');
    await syncRuntime.syncNow();
    expect((await notesRepository.get(id)) === null, 'hard delete did not reach Firestore');
  });
  await step('cleanup', async () => {
    const n = await notesRepository.get(noteId);
    if (n) {
      await notesRepository.softDelete(noteId, n.version);
      await notesRepository.hardDelete(noteId);
    }
    const t = await tasksRepository.get(taskId);
    if (t) {
      await tasksRepository.softDelete(taskId, t.version);
      await tasksRepository.hardDelete(taskId);
    }
    if (folderId) await foldersRepository.hardDelete(folderId);
  });
  return allOk;
}

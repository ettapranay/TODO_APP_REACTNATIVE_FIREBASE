// A simulated phone: its own SQLite database, local repositories and sync engine, talking to a shared FakeRemote.
import {LocalCategoriesRepository, LocalChecklistsRepository, LocalFoldersRepository, LocalNotesRepository, LocalTasksRepository} from '../../src/repositories/local/localRepos';
import {SyncEngine} from '../../src/sync/engine';
import {LocalStore} from '../../src/sync/localStore';
import type {FakeRemote} from './fakeRemote';
import {createTestDb} from './sqljsDb';

export const clock = {t: Date.UTC(2026, 10, 14, 12, 0, 0)};
export const tick = (ms = 1000) => (clock.t += ms);

export async function makeDevice(remote: FakeRemote, opts: {timeoutMs?: number} = {}) {
  const db = await createTestDb();
  const now = () => clock.t;
  const store = new LocalStore(db, now);
  const dev = {
    online: true,
    store,
    notes: new LocalNotesRepository(store, now),
    tasks: new LocalTasksRepository(store, now),
    lists: new LocalChecklistsRepository(store, now),
    folders: new LocalFoldersRepository(store, now),
    cats: new LocalCategoriesRepository(store, now),
    engine: undefined as unknown as SyncEngine,
    sync: (full = false) => dev.engine.syncNow({full}),
  };
  dev.engine = new SyncEngine(store, remote, {now, isOnline: () => dev.online, timeoutMs: opts.timeoutMs ?? 2000, overlapMs: 0});
  return dev;
}
export type Device = Awaited<ReturnType<typeof makeDevice>>;

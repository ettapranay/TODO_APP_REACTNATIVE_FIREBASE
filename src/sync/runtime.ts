import {AppState, type AppStateStatus} from 'react-native';
import NetInfo, {type NetInfoState} from '@react-native-community/netinfo';
import {NotSignedInError} from '../models/common';
import {markDataChanged, notifyRemoteChange} from '../repositories/dataVersion';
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
} from '../repositories/local/localRepos';
import {useSyncStore} from '../store/syncStore';
import {SyncEngine, type SyncResult} from './engine';
import {firestoreRemote} from './firestoreRemote';
import {LocalStore} from './localStore';
import {openUserDb} from './opSqliteDriver';

export interface Repos {
  notes: LocalNotesRepository;
  tasks: LocalTasksRepository;
  checklists: LocalChecklistsRepository;
  folders: LocalFoldersRepository;
  categories: LocalCategoriesRepository;
  habits: LocalHabitsRepository;
  goals: LocalGoalsRepository;
  projects: LocalProjectsRepository;
  events: LocalEventsRepository;
}

const PUSH_DEBOUNCE_MS = 1_500;
const POLL_MS = 90_000;
const FULL_SYNC_META = 'lastFullSyncAt';
const FULL_SYNC_EVERY_MS = 24 * 3_600_000;

/**
 * Owns the open database of the signed-in user, the sync engine, and everything that decides WHEN to sync:
 * start-up, regaining the network, the app returning to the foreground, a local change (debounced) and a timer.
 */
class SyncRuntime {
  private uid: string | null = null;
  private store: LocalStore | null = null;
  private engine: SyncEngine | null = null;
  private _repos: Repos | null = null;
  private online = true;
  paused = false; // development aid: behave as if offline without touching the network (used to stage conflicts)
  private cleanups: (() => void)[] = [];
  private debounce: ReturnType<typeof setTimeout> | null = null;

  repos(): Repos {
    if (!this._repos) throw new NotSignedInError();
    return this._repos;
  }
  localStore(): LocalStore {
    if (!this.store) throw new NotSignedInError();
    return this.store;
  }

  async start(uid: string): Promise<void> {
    if (this.uid === uid && this.store) return;
    await this.stop();
    const db = await openUserDb(uid);
    const store = new LocalStore(db);
    this.uid = uid;
    this.store = store;
    this._repos = {
      notes: new LocalNotesRepository(store),
      tasks: new LocalTasksRepository(store),
      checklists: new LocalChecklistsRepository(store),
      folders: new LocalFoldersRepository(store),
      categories: new LocalCategoriesRepository(store),
      habits: new LocalHabitsRepository(store),
      goals: new LocalGoalsRepository(store),
      projects: new LocalProjectsRepository(store),
      events: new LocalEventsRepository(store),
    };
    this.engine = new SyncEngine(store, firestoreRemote, {isOnline: () => this.online && !this.paused});

    this.cleanups.push(
      store.subscribe(() => {
        markDataChanged();
        void this.refreshCounts();
        this.scheduleSync(PUSH_DEBOUNCE_MS);
      }),
    );
    const onNet = (s: NetInfoState) => {
      const was = this.online;
      this.online = s.isConnected !== false && s.isInternetReachable !== false;
      useSyncStore.getState().set({online: this.online, state: this.online ? useSyncStore.getState().state : 'offline'});
      if (this.online && !was) void this.syncNow();
    };
    this.cleanups.push(NetInfo.addEventListener(onNet));
    NetInfo.fetch().then(onNet);
    const appSub = AppState.addEventListener('change', (s: AppStateStatus) => {
      if (s === 'active') void this.syncNow();
    });
    this.cleanups.push(() => appSub.remove());
    const timer = setInterval(() => AppState.currentState === 'active' && void this.syncNow(), POLL_MS);
    this.cleanups.push(() => clearInterval(timer));

    useSyncStore.getState().set({ready: true});
    await this.refreshCounts();
    void this.syncNow(); // not awaited: the app opens immediately from the local data
  }

  async stop(): Promise<void> {
    if (this.debounce) clearTimeout(this.debounce);
    this.debounce = null;
    this.cleanups.forEach(c => c());
    this.cleanups = [];
    this.engine = null;
    this.store = null;
    this._repos = null;
    this.uid = null;
    useSyncStore.getState().set({ready: false, state: 'idle', pending: 0, failed: 0, retrying: 0, retryError: null, conflictsUnseen: 0, lastSyncAt: null, lastError: null, pendingKeys: {}});
  }

  private scheduleSync(delay: number) {
    if (this.debounce) clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.syncNow(), delay);
  }

  async refreshCounts(): Promise<void> {
    const s = this.store;
    if (!s) return;
    try {
      const [pending, failed, conflicts, last, keys, retrying] = await Promise.all([s.outboxCount(), s.failedCount(), s.conflicts(true), s.getMeta('lastSyncAt'), s.pendingKeys(), s.retryingCount()]);
      useSyncStore.getState().set({
        pending,
        failed,
        retrying: retrying.n,
        retryError: retrying.lastError,
        conflictsUnseen: conflicts.length,
        lastSyncAt: last ? Number(last) : null,
        pendingKeys: Object.fromEntries(keys.map(k => [k, true as const])),
      });
    } catch {
      // the database may have been closed by a sign-out in the meantime
    }
  }

  async syncNow(opts: {full?: boolean} = {}): Promise<SyncResult | null> {
    const engine = this.engine;
    if (!engine) return null;
    const st = useSyncStore.getState();
    st.set({state: 'syncing'});
    try {
      // Permanent deletions on another device cannot be seen by a normal (changes-only) pull, so once a day do a full resync,
      // which also removes local records that no longer exist on the server.
      let full = !!opts.full;
      if (!full && this.store) {
        const last = Number((await this.store.getMeta(FULL_SYNC_META)) ?? 0);
        full = Date.now() - last > FULL_SYNC_EVERY_MS;
      }
      const r = await engine.syncNow({full});
      if (full && !r.offline && !r.error && this.store) await this.store.setMeta(FULL_SYNC_META, String(Date.now()));
      useSyncStore.getState().set({state: r.offline ? 'offline' : r.error ? 'error' : 'idle', lastError: r.error ?? null});
      await this.refreshCounts();
      if (r.merged || r.conflictCopies || r.pulled) notifyRemoteChange();
      return r;
    } catch (e) {
      useSyncStore.getState().set({state: 'error', lastError: String((e as Error).message ?? e)});
      return null;
    }
  }

  async retryFailed(): Promise<void> {
    await this.store?.retryAllNow();
    await this.syncNow();
  }
  async fullResync(): Promise<SyncResult | null> {
    return this.syncNow({full: true});
  }
}

export const syncRuntime = new SyncRuntime();

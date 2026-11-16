import {create} from 'zustand';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error';

interface SyncStoreState {
  ready: boolean; // the local database is open (screens may use the repositories)
  state: SyncState;
  online: boolean;
  pending: number; // changes waiting to be sent
  failed: number; // changes that used up their retries
  retrying: number; // changes the server refused and that are being retried
  retryError: string | null;
  conflictsUnseen: number;
  lastSyncAt: number | null;
  lastError: string | null;
  pendingKeys: Record<string, true>; // "kind:id" of records with unsent changes (for the per-item indicator)
  set: (patch: Partial<Omit<SyncStoreState, 'set'>>) => void;
}

export const useSyncStore = create<SyncStoreState>(set => ({
  ready: false,
  state: 'idle',
  online: true,
  pending: 0,
  failed: 0,
  retrying: 0,
  retryError: null,
  conflictsUnseen: 0,
  lastSyncAt: null,
  lastError: null,
  pendingKeys: {},
  set: patch => set(patch),
}));

/** True while this record still has changes that have not reached the server. */
export const useIsPending = (kind: string, id: string) => useSyncStore(s => !!s.pendingKeys[`${kind}:${id}`]);

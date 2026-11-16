import type {Entity, EntityKind} from './kinds';

/** One document to write to the server. `expectedVersion` is the server version this write is based on (0 = create). */
export interface UpsertItem {
  kind: EntityKind;
  id: string;
  entity: Entity;
  expectedVersion: number;
}

/**
 * Everything the sync engine needs from the server. Implemented on Firestore (firestoreRemote.ts) and by an in-memory fake in the tests.
 * All reads must come from the SERVER, never from a local cache; failures caused by the network must carry code 'sync/offline',
 * 'sync/timeout' or 'firestore/unavailable' (see retry.ts isTransient).
 */
export interface Remote {
  getDoc(kind: EntityKind, id: string): Promise<Entity | null>;
  /** Documents with updatedAt >= sinceMs (oldest first), one page at a time. */
  changedSince(kind: EntityKind, sinceMs: number, cursor: unknown | null): Promise<{docs: Entity[]; cursor: unknown | null}>;
  /** Atomic: either every item is written or none is. A write of version v requires the server to hold version v-1 (create: nothing). */
  upsert(items: UpsertItem[]): Promise<void>;
  /** Permanently deletes a document (only allowed for documents in the trash, except folders and categories). */
  delete(kind: EntityKind, id: string): Promise<void>;
}

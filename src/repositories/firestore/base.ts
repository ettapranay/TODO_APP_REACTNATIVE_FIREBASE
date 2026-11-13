import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  where,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  serverTimestamp,
  writeBatch,
  type QueryConstraint,
  type WriteBatch,
} from '@react-native-firebase/firestore';
import {firebaseAuth, firestoreDb} from '../../services/firebase';
import {ConflictError, NotSignedInError, type BaseEntity, type Page, type PageRequest} from '../../models/common';
import {restorePayload, softDeletePayload, type CreateMeta, type Env} from '../payloads';

export const env: Env = {
  serverTime: () => serverTimestamp(),
  toTimestamp: d => Timestamp.fromDate(d),
};

/** The owner is ALWAYS the signed-in user; callers never pass a user id. (Rules enforce the same on the server.) */
export function currentUid(): string {
  const uid = firebaseAuth().currentUser?.uid;
  if (!uid) throw new NotSignedInError();
  return uid;
}

export const userCollection = (name: string) => collection(firestoreDb(), 'users', currentUid(), name);

// Firestore Timestamp -> Date, recursively (handles nested maps/arrays such as recurrence.until).
export function fromFirestore<T>(id: string, data: Record<string, unknown>): T {
  const walk = (v: unknown): unknown => {
    if (v instanceof Timestamp) return v.toDate();
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return {id, ...(walk(data) as object)} as T;
}

/** Bumped on every successful write made through the repositories; caches (e.g. the search corpus) compare it to know they are stale. */
export const dataVersion = {value: 0};
export const markDataChanged = () => {
  dataVersion.value += 1;
};

export const DEFAULT_PAGE_SIZE = 30;
export const MAX_PAGE_SIZE = 100;

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = 'NotFoundError';
  }
}

type Builders<TInput> = {
  create: (input: TInput, e: Env, meta?: CreateMeta) => Record<string, unknown>;
  update: (patch: TInput, expectedVersion: number, e: Env) => Record<string, unknown>;
};

export class FirestoreRepo<T extends BaseEntity, TInput> {
  constructor(
    protected readonly collectionName: string,
    private readonly build: Builders<TInput>,
    private readonly label: string,
  ) {}

  protected col() {
    return userCollection(this.collectionName);
  }
  protected ref(id: string) {
    return doc(this.col(), id);
  }

  /** Creates a document. The id is generated on the client so offline-created records keep a stable identity. */
  async create(input: TInput, opts?: CreateMeta & {id?: string}): Promise<string> {
    const ref = opts?.id ? this.ref(opts.id) : doc(this.col());
    await setDoc(ref, this.build.create(input, env, opts));
    markDataChanged();
    return ref.id;
  }

  /** Adds an update to an existing write batch (used for multi-document operations such as detaching a folder). */
  queueUpdate(batch: WriteBatch, id: string, patch: TInput, expectedVersion: number) {
    batch.update(this.ref(id), this.build.update(patch, expectedVersion, env));
  }

  /** Every non-archived/non-deleted-agnostic page loop: reads all pages of `fetch` (capped) into one array. */
  static async collectAll<T>(fetch: (cursor: unknown | null) => Promise<Page<T>>, cap = 2000): Promise<T[]> {
    const out: T[] = [];
    let cursor: unknown | null = null;
    do {
      const p: Page<T> = await fetch(cursor);
      out.push(...p.items);
      cursor = p.cursor;
    } while (cursor && out.length < cap);
    return out;
  }

  async get(id: string): Promise<T | null> {
    const snap = await getDoc(this.ref(id));
    return snap.exists() ? fromFirestore<T>(snap.id, snap.data() as Record<string, unknown>) : null;
  }

  /** Optimistic concurrency: `expectedVersion` is the version the caller last read. */
  update(id: string, patch: TInput, expectedVersion: number) {
    return this.write(id, expectedVersion, v => this.build.update(patch, v, env));
  }
  softDelete(id: string, expectedVersion: number) {
    return this.write(id, expectedVersion, v => softDeletePayload(v, env));
  }
  restore(id: string, expectedVersion: number) {
    return this.write(id, expectedVersion, v => restorePayload(v, env));
  }
  /**
   * Permanent delete (only used from Trash / retention cleanup). The rules refuse to delete notes/tasks/checklists that are not
   * in the trash, but the native SDK can resolve the call without reporting that refusal - so verify against the server and
   * fail loudly instead of letting the UI believe the item is gone.
   */
  async hardDelete(id: string): Promise<void> {
    const ref = this.ref(id);
    await deleteDoc(ref);
    markDataChanged();
    const after = await getDocFromServer(ref);
    if (after.exists()) throw new Error(`${this.label} was not deleted. Move it to the trash first.`);
  }

  private async write(id: string, expectedVersion: number, payload: (v: number) => Record<string, unknown>) {
    try {
      await updateDoc(this.ref(id), payload(expectedVersion));
      markDataChanged();
    } catch (e) {
      if ((e as {code?: string}).code === 'firestore/permission-denied' || (e as {code?: string}).code === 'firestore/not-found') {
        // The rules reject writes whose version is not previous+1. Distinguish "stale" from "missing".
        const current = await this.get(id).catch(() => undefined);
        if (current === null) throw new NotFoundError(this.label);
        if (current && current.version !== expectedVersion) throw new ConflictError();
      }
      throw e;
    }
  }

  /** Runs a paginated query. Cursor = last document snapshot of the previous page. */
  protected async page(constraints: QueryConstraint[], req?: PageRequest): Promise<Page<T>> {
    const size = Math.min(req?.pageSize ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    const q = query(this.col(), ...constraints, ...(req?.cursor ? [startAfter(req.cursor as never)] : []), limit(size));
    const snap = await getDocs(q);
    const items = snap.docs.map(d => fromFirestore<T>(d.id, d.data() as Record<string, unknown>));
    return {items, cursor: snap.docs.length === size ? snap.docs[snap.docs.length - 1] : null};
  }

  /** Everything in the trash, most recently deleted first. */
  listTrashed(req?: PageRequest) {
    return this.page([where('isDeleted', '==', true), orderBy('deletedAt', 'desc')], req);
  }

  /**
   * Trashed items deleted before `cutoff`: candidates for the automatic cleanup. Ordered newest-first so the query can use the same
   * composite index as listTrashed (isDeleted, deletedAt desc); the order does not matter for a purge.
   */
  listExpired(cutoff: Date, size = 100) {
    return this.page([where('isDeleted', '==', true), where('deletedAt', '<', Timestamp.fromDate(cutoff)), orderBy('deletedAt', 'desc')], {pageSize: size});
  }

  /**
   * Permanently deletes many documents in write batches (max 400 each). The rules only allow deleting notes, tasks and
   * checklists that are already in the trash, so a batch containing a live item is refused as a whole. The native SDK can resolve
   * a refused delete without reporting it, so the first document of every batch is re-read from the server and a surviving
   * document is reported as an error.
   */
  async hardDeleteMany(ids: string[]): Promise<void> {
    for (let i = 0; i < ids.length; i += 400) {
      const chunk = ids.slice(i, i + 400);
      const batch = writeBatch(firestoreDb());
      chunk.forEach(id => batch.delete(this.ref(id)));
      await batch.commit();
      const survivor = await getDocFromServer(this.ref(chunk[0]));
      if (survivor.exists()) throw new Error(`${this.label} items were not deleted. Make sure they are in the trash.`);
    }
    if (ids.length) markDataChanged();
  }

  /** Incremental pull used by sync: everything changed after `since`, oldest first. */
  changedSince(since: Date, pageSize = 100) {
    return this.page([where('updatedAt', '>', Timestamp.fromDate(since)), orderBy('updatedAt', 'asc')], {pageSize});
  }
}

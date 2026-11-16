// The sync engine's connection to Cloud Firestore. All reads are forced to the SERVER (never the SDK cache).
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';
import {currentUid, fromFirestore} from '../repositories/firestore/base';
import {firestoreDb} from '../services/firebase';
import {COLLECTION, remoteFieldsOf, type Entity, type EntityKind} from './kinds';
import type {Remote, UpsertItem} from './remote';

const PAGE = 100;
const col = (kind: EntityKind) => collection(firestoreDb(), 'users', currentUid(), COLLECTION[kind]);

/** Dates -> Firestore Timestamps, recursively (recurrence.until lives inside a map). */
function toFirestoreValue(v: unknown): unknown {
  if (v instanceof Date) return Timestamp.fromDate(v);
  if (Array.isArray(v)) return v.map(toFirestoreValue);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, toFirestoreValue(x)]));
  return v;
}

/**
 * The exact document the security rules expect:
 *  - version = server version + 1 (create: 1), updatedAt = server time;
 *  - createdAt: the original time of a record created offline, unless that is too recent to trust the phone's clock
 *    (rules require createdAt <= server time), in which case the server's time is used.
 */
export function toDocument(item: UpsertItem): Record<string, unknown> {
  const fields = remoteFieldsOf(item.kind, item.entity as Record<string, unknown>);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = toFirestoreValue(v);
  out.version = item.expectedVersion + 1;
  out.updatedAt = serverTimestamp();
  if (item.expectedVersion === 0) {
    const created = item.entity.createdAt.getTime();
    out.createdAt = created < Date.now() - 5 * 60_000 ? Timestamp.fromMillis(created) : serverTimestamp();
  } else {
    // Never send createdAt on an update. The server keeps its own (microsecond) value, our copy is rounded to milliseconds,
    // and the rules require createdAt to be unchanged, so sending it back would be rejected as permission-denied.
    delete out.createdAt;
  }
  return out;
}

export const firestoreRemote: Remote = {
  async getDoc(kind, id) {
    const snap = await getDocFromServer(doc(col(kind), id));
    return snap.exists() ? fromFirestore<Entity>(snap.id, snap.data() as Record<string, unknown>) : null;
  },

  async changedSince(kind, sinceMs, cursor) {
    const q = query(
      col(kind),
      where('updatedAt', '>=', Timestamp.fromMillis(sinceMs)),
      orderBy('updatedAt', 'asc'),
      ...(cursor ? [startAfter(cursor as never)] : []),
      limit(PAGE),
    );
    const snap = await getDocsFromServer(q);
    return {
      docs: snap.docs.map(d => fromFirestore<Entity>(d.id, d.data() as Record<string, unknown>)),
      cursor: snap.docs.length === PAGE ? snap.docs[snap.docs.length - 1] : null,
    };
  },

  async upsert(items) {
    const batch = writeBatch(firestoreDb());
    for (const it of items) {
      const ref = doc(col(it.kind), it.id);
      const data = toDocument(it);
      if (it.expectedVersion === 0) batch.set(ref, data);
      else batch.update(ref, data);
    }
    await batch.commit();
  },

  async delete(kind, id) {
    await deleteDoc(doc(col(kind), id));
  },
};

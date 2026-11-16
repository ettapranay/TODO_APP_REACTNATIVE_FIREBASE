// In-memory stand-in for Firestore used to test the sync engine. It enforces the same rules the real security rules do:
// create needs version 1 and no existing doc; an update needs the server to hold exactly version-1; notes/tasks/checklists can only
// be deleted from the trash. It can go offline, lose an acknowledgement, or reject everything.
import {REMOTE_FIELDS, type Entity, type EntityKind} from '../../src/sync/kinds';
import type {Remote, UpsertItem} from '../../src/sync/remote';

const denied = () => Object.assign(new Error('permission denied'), {code: 'firestore/permission-denied'});
const clone = (e: Entity): Entity => ({...e, createdAt: new Date(e.createdAt), updatedAt: new Date(e.updatedAt), deletedAt: e.deletedAt ? new Date(e.deletedAt) : null});

export class FakeRemote implements Remote {
  docs = new Map<string, Entity>();
  offline = false;
  dropAckOnce = false; // the next upsert is applied on the server but the caller gets a timeout
  rejectAll = false; // every upsert is refused (like a rule that rejects the data)
  afterApply: (() => Promise<void>) | null = null; // runs once after an upsert is applied on the server and before the caller hears back
  pageSize = 2;
  upsertCalls = 0;
  docsWritten = 0;
  changedSinceCalls: {kind: EntityKind; since: number}[] = [];
  private clock = Date.UTC(2026, 10, 14, 10, 0, 0);

  private key = (k: EntityKind, id: string) => `${k}/${id}`;
  private guard() {
    if (this.offline) throw Object.assign(new Error('offline'), {code: 'sync/offline'});
  }
  private stamp() {
    this.clock += 1000;
    return new Date(this.clock);
  }

  /** Test helper: write a document as "another device / the console" would. */
  seed(kind: EntityKind, e: Entity) {
    this.docs.set(this.key(kind, e.id), clone({...e, updatedAt: this.stamp()}));
  }
  all(kind: EntityKind): Entity[] {
    return [...this.docs.entries()].filter(([k]) => k.startsWith(`${kind}/`)).map(([, v]) => v);
  }
  doc(kind: EntityKind, id: string): Entity | undefined {
    return this.docs.get(this.key(kind, id));
  }

  async getDoc(kind: EntityKind, id: string) {
    this.guard();
    const d = this.docs.get(this.key(kind, id));
    return d ? clone(d) : null;
  }

  async changedSince(kind: EntityKind, sinceMs: number, cursor: unknown | null) {
    this.guard();
    this.changedSinceCalls.push({kind, since: sinceMs});
    const all = this.all(kind)
      .filter(d => d.updatedAt.getTime() >= sinceMs)
      .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime() || a.id.localeCompare(b.id));
    const start = typeof cursor === 'number' ? cursor : 0;
    const docs = all.slice(start, start + this.pageSize).map(clone);
    return {docs, cursor: start + this.pageSize < all.length ? start + this.pageSize : null};
  }

  async upsert(items: UpsertItem[]) {
    this.guard();
    this.upsertCalls += 1;
    if (this.rejectAll) throw denied();
    for (const it of items) {
      const existing = this.docs.get(this.key(it.kind, it.id));
      if (it.expectedVersion === 0 ? existing : !existing || existing.version !== it.expectedVersion) throw denied();
    }
    for (const it of items) {
      const fields: Record<string, unknown> = {};
      for (const f of REMOTE_FIELDS[it.kind]) if (it.entity[f] !== undefined) fields[f] = it.entity[f];
      this.docs.set(this.key(it.kind, it.id), clone({...fields, id: it.id, version: it.expectedVersion + 1, updatedAt: this.stamp()} as Entity));
      this.docsWritten += 1;
    }
    if (this.afterApply) {
      const hook = this.afterApply;
      this.afterApply = null;
      await hook();
    }
    if (this.dropAckOnce) {
      this.dropAckOnce = false;
      throw Object.assign(new Error('timed out'), {code: 'sync/timeout'});
    }
  }

  async delete(kind: EntityKind, id: string) {
    this.guard();
    const d = this.docs.get(this.key(kind, id));
    if (!d) return;
    if ((kind === 'note' || kind === 'task' || kind === 'checklist') && !d.isDeleted) throw denied();
    this.docs.delete(this.key(kind, id));
  }
}

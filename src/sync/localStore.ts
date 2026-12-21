import type {Db, Row, Scalar} from './db';
import {REMOTE_FIELDS, parse, sameValue, stringify, withDefaults, type Entity, type EntityKind} from './kinds';
import {mergeThreeWay} from './merge';
import {MAX_ATTEMPTS, nextRetryAt} from './retry';
import {newId} from '../utils/id';

export type OutboxOp = 'upsert' | 'delete';
export interface OutboxItem {
  kind: EntityKind;
  id: string;
  op: OutboxOp;
  payload: string | null;
  attempts: number;
  nextRetryAt: number;
  lastError: string | null;
  createdAt: number;
}
export interface SyncRow {
  kind: EntityKind;
  id: string;
  entity: Entity;
  serverVersion: number;
  dirty: boolean;
  base: Entity | null;
}
export type ApplyResult = 'inserted' | 'replaced' | 'refreshed' | 'ignored' | 'merged' | 'conflict-copy';
export interface ConflictRecord {
  id: number;
  kind: EntityKind;
  entityId: string;
  copyId: string | null;
  fields: string[];
  at: number;
  seen: boolean;
}
export interface QueryOptions {
  where?: string; // extra SQL condition, e.g. "isDeleted = 0 AND isPinned = 1"
  params?: Scalar[];
  orderBy?: string;
  limit?: number;
  offset?: number;
}

const ms = (d: Date | null | undefined): number | null => (d instanceof Date ? d.getTime() : null);
const flag = (v: unknown): number => (v ? 1 : 0);

/** The indexed columns derived from an entity (everything else stays in the JSON). */
function columnsOf(e: Entity): Record<string, Scalar> {
  return {
    isDeleted: flag(e.isDeleted),
    isArchived: flag(e.isArchived),
    isPinned: flag(e.isPinned),
    isCompleted: flag(e.isCompleted),
    folderId: (e.folderId as string | null | undefined) ?? null,
    categoryId: (e.categoryId as string | null | undefined) ?? null,
    status: (e.status as string | undefined) ?? null,
    priority: (e.priority as string | undefined) ?? null,
    title: ((e.title ?? e.name) as string | undefined) ?? null,
    createdAt: ms(e.createdAt) ?? 0,
    updatedAt: ms(e.updatedAt) ?? 0,
    deletedAt: ms(e.deletedAt),
    dueDate: ms(e.dueDate as Date | null | undefined),
    completedAt: ms(e.completedAt as Date | null | undefined),
  };
}
const COLS = ['isDeleted', 'isArchived', 'isPinned', 'isCompleted', 'folderId', 'categoryId', 'status', 'priority', 'title', 'createdAt', 'updatedAt', 'deletedAt', 'dueDate', 'completedAt'];

const toSyncRow = (r: Row): SyncRow => {
  const kind = r.kind as EntityKind;
  return {
    kind,
    id: r.id as string,
    entity: withDefaults(kind, parse<Entity>(r.json as string)),
    serverVersion: r.serverVersion as number,
    dirty: r.dirty === 1,
    base: r.baseJson ? withDefaults(kind, parse<Entity>(r.baseJson as string)) : null,
  };
};

const IGNORED_FOR_EQUALITY = new Set(['version', 'updatedAt']);
/** Do two entities have the same synchronised content? (ignores version and the server-controlled timestamp) */
export function sameRemoteContent(kind: EntityKind, a: Entity, b: Entity): boolean {
  return REMOTE_FIELDS[kind].every(f => IGNORED_FOR_EQUALITY.has(f) || sameValue(a[f], b[f]));
}

export class LocalStore {
  private listeners = new Set<() => void>();
  constructor(
    private readonly db: Db,
    private readonly now: () => number = Date.now,
    private readonly inTx = false,
    private readonly parent?: LocalStore,
  ) {}

  // ---------------------------------------------------------------- change notification
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(): void {
    if (this.parent) {
      this.parent.emit();
      return;
    }
    if (!this.inTx) this.listeners.forEach(l => l());
  }

  /** Runs `fn` atomically; listeners are notified once, after the commit. */
  async tx<T>(fn: (s: LocalStore) => Promise<T>): Promise<T> {
    if (this.inTx) return fn(this);
    const result = await this.db.transaction(t => fn(new LocalStore(t, this.now, true, this)));
    this.emit();
    return result;
  }

  // ---------------------------------------------------------------- reads
  async getRow(kind: EntityKind, id: string): Promise<SyncRow | null> {
    const rows = await this.db.all('SELECT * FROM entities WHERE kind = ? AND id = ?', [kind, id]);
    return rows[0] ? toSyncRow(rows[0]) : null;
  }
  async get(kind: EntityKind, id: string): Promise<Entity | null> {
    return (await this.getRow(kind, id))?.entity ?? null;
  }
  async query(kind: EntityKind, o: QueryOptions = {}): Promise<Entity[]> {
    const params: Scalar[] = [kind, ...(o.params ?? [])];
    let sql = `SELECT json FROM entities WHERE kind = ?${o.where ? ` AND (${o.where})` : ''}`;
    if (o.orderBy) sql += ` ORDER BY ${o.orderBy}`;
    if (o.limit !== undefined) {
      sql += ' LIMIT ? OFFSET ?';
      params.push(o.limit, o.offset ?? 0);
    }
    return (await this.db.all(sql, params)).map(r => withDefaults(kind, parse<Entity>(r.json as string)));
  }
  async count(kind: EntityKind, where?: string, params: Scalar[] = []): Promise<number> {
    const r = await this.db.all<{n: number}>(`SELECT COUNT(*) AS n FROM entities WHERE kind = ?${where ? ` AND (${where})` : ''}`, [kind, ...params]);
    return r[0]?.n ?? 0;
  }

  // ---------------------------------------------------------------- local writes (every one queues a push)
  private async writeRow(kind: EntityKind, e: Entity, serverVersion: number, dirty: boolean, base: Entity | null, insert: boolean) {
    const c = columnsOf(e);
    if (insert) {
      await this.db.run(
        `INSERT OR REPLACE INTO entities (kind, id, json, ${COLS.join(', ')}, serverVersion, dirty, baseJson) VALUES (?, ?, ?, ${COLS.map(() => '?').join(', ')}, ?, ?, ?)`,
        [kind, e.id, stringify(e), ...COLS.map(k => c[k]), serverVersion, dirty ? 1 : 0, base ? stringify(base) : null],
      );
    } else {
      await this.db.run(`UPDATE entities SET json = ?, ${COLS.map(k => `${k} = ?`).join(', ')}, serverVersion = ?, dirty = ?, baseJson = ? WHERE kind = ? AND id = ?`, [
        stringify(e),
        ...COLS.map(k => c[k]),
        serverVersion,
        dirty ? 1 : 0,
        base ? stringify(base) : null,
        kind,
        e.id,
      ]);
    }
  }

  private async enqueueUpsert(kind: EntityKind, id: string) {
    await this.db.run(
      `INSERT INTO outbox (kind, id, op, payload, attempts, nextRetryAt, lastError, createdAt) VALUES (?, ?, 'upsert', NULL, 0, 0, NULL, ?)
       ON CONFLICT(kind, id) DO UPDATE SET op = 'upsert', payload = NULL, attempts = 0, nextRetryAt = 0, lastError = NULL`,
      [kind, id, this.now()],
    );
  }

  /** A brand-new record created on this device (not on the server yet). */
  insertLocal(kind: EntityKind, e: Entity): Promise<void> {
    return this.tx(async s => {
      await s.writeRow(kind, e, 0, true, null, true);
      await s.enqueueUpsert(kind, e.id);
    });
  }

  /** A local edit of an existing record. */
  saveLocal(kind: EntityKind, e: Entity): Promise<void> {
    return this.tx(async s => {
      const row = await s.getRow(kind, e.id);
      if (!row) throw new Error(`${kind} ${e.id} does not exist locally`);
      await s.writeRow(kind, e, row.serverVersion, true, row.base, false);
      await s.enqueueUpsert(kind, e.id);
    });
  }

  /** Permanent deletion on this device; the server copy is removed by the next sync. */
  removeLocal(kind: EntityKind, id: string): Promise<void> {
    return this.tx(async s => {
      const row = await s.getRow(kind, id);
      if (!row) return;
      await s.db.run('DELETE FROM entities WHERE kind = ? AND id = ?', [kind, id]);
      if (row.serverVersion === 0) {
        await s.db.run('DELETE FROM outbox WHERE kind = ? AND id = ?', [kind, id]); // never reached the server: nothing to delete there
        return;
      }
      await s.db.run(
        `INSERT INTO outbox (kind, id, op, payload, attempts, nextRetryAt, lastError, createdAt) VALUES (?, ?, 'delete', ?, 0, 0, NULL, ?)
         ON CONFLICT(kind, id) DO UPDATE SET op = 'delete', payload = excluded.payload, attempts = 0, nextRetryAt = 0, lastError = NULL`,
        [kind, id, stringify({serverVersion: row.serverVersion, doc: row.entity}), s.now()],
      );
    });
  }

  // ---------------------------------------------------------------- outbox (used by the sync engine)
  private toOutbox = (r: Row): OutboxItem => ({
    kind: r.kind as EntityKind,
    id: r.id as string,
    op: r.op as OutboxOp,
    payload: (r.payload as string | null) ?? null,
    attempts: r.attempts as number,
    nextRetryAt: r.nextRetryAt as number,
    lastError: (r.lastError as string | null) ?? null,
    createdAt: r.createdAt as number,
  });
  /** Items that may be pushed now (their back-off has elapsed and the attempt budget is not used up), oldest first. */
  async outboxDue(now: number = this.now()): Promise<OutboxItem[]> {
    return (await this.db.all('SELECT * FROM outbox WHERE nextRetryAt <= ? AND attempts < ? ORDER BY createdAt, kind, id', [now, MAX_ATTEMPTS])).map(this.toOutbox);
  }
  async outboxAll(): Promise<OutboxItem[]> {
    return (await this.db.all('SELECT * FROM outbox ORDER BY createdAt, kind, id')).map(this.toOutbox);
  }
  async outboxCount(): Promise<number> {
    return (await this.db.all<{n: number}>('SELECT COUNT(*) AS n FROM outbox'))[0].n;
  }
  async failedCount(): Promise<number> {
    return (await this.db.all<{n: number}>('SELECT COUNT(*) AS n FROM outbox WHERE attempts >= ?', [MAX_ATTEMPTS]))[0].n;
  }
  /** Entries the server has refused at least once (they are still being retried, but something is wrong). */
  async retryingCount(): Promise<{n: number; lastError: string | null}> {
    const rows = await this.db.all('SELECT lastError FROM outbox WHERE attempts > 0 ORDER BY attempts DESC');
    return {n: rows.length, lastError: rows.length ? ((rows[0].lastError as string | null) ?? null) : null};
  }
  async isPending(kind: EntityKind, id: string): Promise<boolean> {
    return (await this.db.all('SELECT 1 AS x FROM outbox WHERE kind = ? AND id = ?', [kind, id])).length > 0;
  }
  async pendingKeys(): Promise<string[]> {
    return (await this.db.all('SELECT kind, id FROM outbox')).map(r => `${r.kind}:${r.id}`);
  }
  /** User pressed "retry": give every failed item a fresh budget and make it due immediately. */
  async retryAllNow(): Promise<void> {
    await this.db.run('UPDATE outbox SET attempts = 0, nextRetryAt = 0, lastError = NULL');
    this.emit();
  }

  /** A push succeeded. If the record changed locally meanwhile it stays queued (with the new server version as its base). */
  markPushed(kind: EntityKind, id: string, pushed: Entity, localVersionAtPush: number): Promise<void> {
    return this.tx(async s => {
      const row = await s.getRow(kind, id);
      if (!row) {
        // The record was deleted here while its upload was in flight, and the local delete assumed "never reached the server".
        // The server now has it, so queue the server-side delete (otherwise it would come back as an orphan).
        await s.db.run(
          `INSERT INTO outbox (kind, id, op, payload, attempts, nextRetryAt, lastError, createdAt) VALUES (?, ?, 'delete', ?, 0, 0, NULL, ?)
           ON CONFLICT(kind, id) DO UPDATE SET op = 'delete', payload = excluded.payload, attempts = 0, nextRetryAt = 0, lastError = NULL`,
          [kind, id, stringify({serverVersion: pushed.version, doc: pushed}), s.now()],
        );
        return;
      }
      const unchanged = row.entity.version === localVersionAtPush;
      await s.db.run('UPDATE entities SET serverVersion = ?, baseJson = ?, dirty = ? WHERE kind = ? AND id = ?', [pushed.version, stringify(pushed), unchanged ? 0 : 1, kind, id]);
      if (unchanged) await s.db.run('DELETE FROM outbox WHERE kind = ? AND id = ?', [kind, id]);
      else await s.db.run('UPDATE outbox SET attempts = 0, nextRetryAt = 0, lastError = NULL WHERE kind = ? AND id = ?', [kind, id]);
    });
  }
  /** A delete was pushed (or was already gone). */
  async clearOutbox(kind: EntityKind, id: string): Promise<void> {
    await this.db.run('DELETE FROM outbox WHERE kind = ? AND id = ?', [kind, id]);
    this.emit();
  }
  async recordFailure(kind: EntityKind, id: string, error: string, transient: boolean, now: number = this.now()): Promise<void> {
    const r = (await this.db.all<{attempts: number}>('SELECT attempts FROM outbox WHERE kind = ? AND id = ?', [kind, id]))[0];
    if (!r) return;
    const attempts = transient ? r.attempts : r.attempts + 1;
    const next = transient ? now + 5_000 : nextRetryAt(now, attempts);
    await this.db.run('UPDATE outbox SET attempts = ?, nextRetryAt = ?, lastError = ? WHERE kind = ? AND id = ?', [attempts, next, error.slice(0, 300), kind, id]);
    this.emit();
  }
  /** The server no longer has this record (deleted from another device) but we still have local edits: queue it for re-creation. */
  requeueAsCreate(kind: EntityKind, id: string): Promise<void> {
    return this.tx(async s => {
      const row = await s.getRow(kind, id);
      if (!row) return;
      await s.db.run('UPDATE entities SET serverVersion = 0, baseJson = NULL, dirty = 1 WHERE kind = ? AND id = ?', [kind, id]);
      await s.enqueueUpsert(kind, id);
    });
  }

  // ---------------------------------------------------------------- applying server changes
  /** Folds one server document into the local database (idempotent: applying the same document twice changes nothing). */
  applyRemote(kind: EntityKind, remote: Entity): Promise<ApplyResult> {
    return this.tx(async s => {
      const row = await s.getRow(kind, remote.id);
      if (!row) {
        // We deleted this record here and the server delete is still queued: the server copy that arrives now is the one about to
        // be deleted, so it must not come back (it would sit in the trash as a ghost until the next full re-sync).
        const pendingDelete = await s.db.all("SELECT 1 AS x FROM outbox WHERE kind = ? AND id = ? AND op = 'delete'", [kind, remote.id]);
        if (pendingDelete.length) return 'ignored';
        await s.writeRow(kind, remote, remote.version, false, remote, true);
        return 'inserted';
      }
      if (remote.version < row.serverVersion) return 'ignored'; // an older copy than the one we know
      if (remote.version === row.serverVersion) {
        // our own write coming back (or a re-read): remember the server's exact copy as the merge base. The local record is kept as
        // it is (its version number is what open screens hold; replacing it would make them look stale for no reason).
        await s.db.run('UPDATE entities SET baseJson = ? WHERE kind = ? AND id = ?', [stringify(remote), kind, remote.id]);
        return 'refreshed';
      }
      // LOCAL version numbers only ever go up. If a screen still holds the version it read earlier, it must NOT match after the
      // content was replaced by newer server data (otherwise a stale screen could silently overwrite that data).
      const nextLocalVersion = Math.max(row.entity.version, remote.version) + 1;
      if (!row.dirty) {
        await s.writeRow(kind, {...remote, version: nextLocalVersion}, remote.version, false, remote, false);
        return 'replaced';
      }
      // changed on both sides since the last sync
      const {merged, textConflict, conflictFields} = mergeThreeWay(kind, row.base, row.entity, remote);
      let copyId: string | null = null;
      if (textConflict) {
        const now = new Date(s.now());
        const copy: Entity = {...row.entity, id: newId(), version: 1, createdAt: now, updatedAt: now, isDeleted: false, deletedAt: null};
        const titleKey = copy.name !== undefined ? 'name' : 'title';
        copy[titleKey] = `${String(copy[titleKey] || 'Untitled')} (conflict copy)`;
        await s.writeRow(kind, copy, 0, true, null, true);
        await s.enqueueUpsert(kind, copy.id);
        copyId = copy.id;
        await s.db.run('INSERT INTO conflicts (kind, entityId, copyId, fields, at, seen) VALUES (?, ?, ?, ?, ?, 0)', [kind, remote.id, copy.id, conflictFields.join(','), s.now()]);
      }
      const ahead: Entity = {...merged, version: nextLocalVersion, updatedAt: new Date(s.now())};
      const differs = !sameRemoteContent(kind, ahead, remote);
      await s.writeRow(kind, differs ? ahead : {...remote, version: nextLocalVersion}, remote.version, differs, remote, false);
      if (differs) await s.enqueueUpsert(kind, remote.id);
      else await s.db.run('DELETE FROM outbox WHERE kind = ? AND id = ?', [kind, remote.id]);
      return textConflict ? 'conflict-copy' : 'merged';
    });
  }

  /** After a FULL download: forget local records the server no longer has (unless they carry unsent changes). */
  pruneMissing(kind: EntityKind, serverIds: Set<string>): Promise<number> {
    return this.tx(async s => {
      const rows = await s.db.all('SELECT id FROM entities WHERE kind = ? AND dirty = 0 AND serverVersion > 0', [kind]);
      let n = 0;
      for (const r of rows) {
        if (!serverIds.has(r.id as string)) {
          await s.db.run('DELETE FROM entities WHERE kind = ? AND id = ?', [kind, r.id as string]);
          n += 1;
        }
      }
      return n;
    });
  }

  // ---------------------------------------------------------------- meta + conflict log
  async getMeta(key: string): Promise<string | null> {
    const r = await this.db.all('SELECT value FROM meta WHERE key = ?', [key]);
    return r[0] ? (r[0].value as string) : null;
  }
  async setMeta(key: string, value: string): Promise<void> {
    await this.db.run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
  }
  async conflicts(unseenOnly = false): Promise<ConflictRecord[]> {
    const rows = await this.db.all(`SELECT * FROM conflicts ${unseenOnly ? 'WHERE seen = 0' : ''} ORDER BY at DESC LIMIT 100`);
    return rows.map(r => ({id: r.id as number, kind: r.kind as EntityKind, entityId: r.entityId as string, copyId: (r.copyId as string | null) ?? null, fields: String(r.fields ?? '').split(',').filter(Boolean), at: r.at as number, seen: r.seen === 1}));
  }
  async markConflictsSeen(): Promise<void> {
    await this.db.run('UPDATE conflicts SET seen = 1 WHERE seen = 0');
    this.emit();
  }
  /** Sign-out / account switch: forget everything. */
  async wipe(): Promise<void> {
    await this.tx(async s => {
      for (const t of ['entities', 'outbox', 'meta', 'conflicts']) await s.db.run(`DELETE FROM ${t}`);
    });
  }
}

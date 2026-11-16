import {KINDS, parse, type Entity, type EntityKind} from './kinds';
import {LocalStore, sameRemoteContent, type OutboxItem} from './localStore';
import type {Remote, UpsertItem} from './remote';
import {isTransient} from './retry';

export interface SyncResult {
  pushed: number;
  deleted: number;
  pulled: number;
  merged: number;
  conflictCopies: number;
  requeued: number;
  failed: number;
  offline: boolean;
  error?: string;
}
const empty = (): SyncResult => ({pushed: 0, deleted: 0, pulled: 0, merged: 0, conflictCopies: 0, requeued: 0, failed: 0, offline: false});

export interface EngineConfig {
  now?: () => number;
  isOnline?: () => boolean;
  /** Documents per atomic write (the server allows 500 operations per batch). */
  batchSize?: number;
  /** Give up waiting for the server after this long (a hung write must not block the queue). */
  timeoutMs?: number;
  /** Re-read this much before the saved cursor so documents written at the same instant are never missed. */
  overlapMs?: number;
}

const META_CURSOR = (k: EntityKind) => `pullCursor:${k}`;
const META_LAST_SYNC = 'lastSyncAt';

export class SyncEngine {
  private running: Promise<SyncResult> | null = null;
  private again = false;
  private readonly now: () => number;
  private readonly batchSize: number;
  private readonly timeoutMs: number;
  private readonly overlapMs: number;
  private readonly isOnline: () => boolean;

  constructor(private readonly store: LocalStore, private readonly remote: Remote, cfg: EngineConfig = {}) {
    this.now = cfg.now ?? Date.now;
    this.batchSize = cfg.batchSize ?? 100;
    this.timeoutMs = cfg.timeoutMs ?? 20_000;
    this.overlapMs = cfg.overlapMs ?? 2_000;
    this.isOnline = cfg.isOnline ?? (() => true);
  }

  /**
   * Pushes pending changes, then downloads server changes. Calls made while a sync is running do not start a second one: they ask
   * for one more round after the current one (so a change made mid-sync is never left behind).
   */
  syncNow(opts: {full?: boolean} = {}): Promise<SyncResult> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      let total = empty();
      let first = true;
      try {
        do {
          this.again = false;
          total = add(total, await this.round(!!opts.full && first));
          first = false;
          if (total.offline || total.error) break;
        } while (this.again);
        if (!total.offline) await this.store.setMeta(META_LAST_SYNC, String(this.now()));
        return total;
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  private async round(full: boolean): Promise<SyncResult> {
    const r = empty();
    if (!this.isOnline()) return {...r, offline: true};
    for (let pass = 0; pass < 3; pass++) {
      const before = r.merged + r.conflictCopies + r.requeued;
      const p = await this.push();
      Object.assign(r, add(r, p));
      if (r.offline || r.error) return r;
      const q = await this.pull(pass === 0 && full);
      Object.assign(r, add(r, q));
      if (r.offline || r.error) return r;
      // a pull that merged or re-queued something has produced new work to push: go around again
      if (r.merged + r.conflictCopies + r.requeued === before && (await this.store.outboxDue(this.now())).length === 0) break;
    }
    return r;
  }

  // ------------------------------------------------------------------------------------------------------ push
  private withTimeout<T>(p: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const t = setTimeout(() => reject(Object.assign(new Error('The server did not answer in time'), {code: 'sync/timeout'})), this.timeoutMs);
      p.then(
        v => {
          clearTimeout(t);
          resolve(v);
        },
        e => {
          clearTimeout(t);
          reject(e);
        },
      );
    });
  }

  private async push(): Promise<SyncResult> {
    const r = empty();
    const due = await this.store.outboxDue(this.now());
    const upserts = due.filter(o => o.op === 'upsert');
    const deletes = due.filter(o => o.op === 'delete');

    // 1) upserts, in atomic batches; a batch that fails for a non-network reason is retried item by item to isolate the culprit
    for (let i = 0; i < upserts.length; i += this.batchSize) {
      const prepared = await this.prepare(upserts.slice(i, i + this.batchSize));
      if (!prepared.length) continue;
      try {
        await this.withTimeout(this.remote.upsert(prepared.map(p => p.item)));
        for (const p of prepared) await this.markPushed(p);
        r.pushed += prepared.length;
      } catch (e) {
        if (isTransient(e)) {
          await this.failAll(prepared.map(p => p.out), e, true);
          return {...r, offline: true, error: undefined};
        }
        for (const p of prepared) {
          try {
            await this.withTimeout(this.remote.upsert([p.item]));
            await this.markPushed(p);
            r.pushed += 1;
          } catch (e2) {
            const outcome = await this.handlePushFailure(p, e2);
            if (outcome === 'offline') return {...r, offline: true};
            if (outcome === 'merged') r.merged += 1;
            else if (outcome === 'copy') r.conflictCopies += 1;
            else if (outcome === 'requeued') r.requeued += 1;
            else if (outcome === 'landed') r.pushed += 1;
            else r.failed += 1;
          }
        }
      }
    }

    // 2) deletes
    for (const o of deletes) {
      try {
        await this.pushDelete(o);
        r.deleted += 1;
      } catch (e) {
        if (isTransient(e)) {
          await this.store.recordFailure(o.kind, o.id, String((e as Error).message ?? e), true, this.now());
          return {...r, offline: true};
        }
        await this.store.recordFailure(o.kind, o.id, String((e as Error).message ?? e), false, this.now());
        r.failed += 1;
      }
    }
    return r;
  }

  private async prepare(items: OutboxItem[]) {
    const out: {out: OutboxItem; item: UpsertItem; localVersion: number; serverVersion: number}[] = [];
    for (const o of items) {
      const row = await this.store.getRow(o.kind, o.id);
      if (!row) {
        await this.store.clearOutbox(o.kind, o.id); // deleted locally while it was queued
        continue;
      }
      out.push({out: o, item: {kind: o.kind, id: o.id, entity: row.entity, expectedVersion: row.serverVersion}, localVersion: row.entity.version, serverVersion: row.serverVersion});
    }
    return out;
  }

  private async markPushed(p: {out: OutboxItem; item: UpsertItem; localVersion: number; serverVersion: number}) {
    const pushed: Entity = {...p.item.entity, version: p.serverVersion + 1, updatedAt: new Date(this.now())};
    await this.store.markPushed(p.out.kind, p.out.id, pushed, p.localVersion);
  }

  private async failAll(items: OutboxItem[], e: unknown, transient: boolean) {
    for (const o of items) await this.store.recordFailure(o.kind, o.id, String((e as Error).message ?? e), transient, this.now());
  }

  /**
   * A single write was refused. Find out why by looking at the server's copy:
   *  - it already holds exactly our change (the acknowledgement was lost)  -> 'landed'
   *  - it is gone (deleted on another device) and we have edits           -> re-create it from our copy ('requeued')
   *  - it changed on another device                                       -> merge ('merged' / 'copy')
   *  - none of the above (e.g. a rule rejects our data)                   -> count a failed attempt
   */
  private async handlePushFailure(p: {out: OutboxItem; item: UpsertItem; localVersion: number; serverVersion: number}, error: unknown): Promise<'offline' | 'landed' | 'requeued' | 'merged' | 'copy' | 'failed'> {
    const {kind, id} = p.out;
    if (isTransient(error)) {
      await this.store.recordFailure(kind, id, String((error as Error).message ?? error), true, this.now());
      return 'offline';
    }
    let remoteDoc: Entity | null;
    try {
      remoteDoc = await this.withTimeout(this.remote.getDoc(kind, id));
    } catch (e) {
      const transient = isTransient(e);
      await this.store.recordFailure(kind, id, String((e as Error).message ?? e), transient, this.now());
      return transient ? 'offline' : 'failed';
    }
    if (!remoteDoc) {
      if (p.serverVersion > 0) {
        await this.store.requeueAsCreate(kind, id);
        return 'requeued';
      }
      await this.store.recordFailure(kind, id, String((error as Error).message ?? error), false, this.now());
      return 'failed';
    }
    if (remoteDoc.version === p.serverVersion + 1 && sameRemoteContent(kind, p.item.entity, remoteDoc)) {
      await this.store.markPushed(kind, id, remoteDoc, p.localVersion);
      return 'landed';
    }
    if (remoteDoc.version > p.serverVersion || p.serverVersion === 0) {
      const res = await this.store.applyRemote(kind, remoteDoc);
      if (res === 'conflict-copy') return 'copy';
      if (res === 'merged' || res === 'replaced' || res === 'refreshed') return 'merged';
    }
    await this.store.recordFailure(kind, id, String((error as Error).message ?? error), false, this.now());
    return 'failed';
  }

  private async pushDelete(o: OutboxItem): Promise<void> {
    const info = parse<{serverVersion: number; doc: Entity}>(o.payload ?? '{"serverVersion":0}');
    if (!info.serverVersion) {
      await this.store.clearOutbox(o.kind, o.id);
      return;
    }
    const current = await this.withTimeout(this.remote.getDoc(o.kind, o.id));
    if (current) {
      const needsTrashFirst = o.kind !== 'folder' && o.kind !== 'category' && !current.isDeleted;
      if (needsTrashFirst) {
        // The server may not have heard that this item was trashed (we were offline): the rules only allow deleting trashed items.
        const trashed: Entity = {...info.doc, isDeleted: true, deletedAt: info.doc.deletedAt ?? new Date(this.now())};
        await this.withTimeout(this.remote.upsert([{kind: o.kind, id: o.id, entity: trashed, expectedVersion: current.version}]));
      }
      await this.withTimeout(this.remote.delete(o.kind, o.id));
    }
    await this.store.clearOutbox(o.kind, o.id);
  }

  // ------------------------------------------------------------------------------------------------------ pull
  private async pull(full: boolean): Promise<SyncResult> {
    const r = empty();
    for (const kind of KINDS) {
      try {
        const saved = full ? 0 : Number((await this.store.getMeta(META_CURSOR(kind))) ?? 0);
        const since = Math.max(0, saved - (saved ? this.overlapMs : 0));
        let cursor: unknown | null = null;
        let newest = saved;
        const seen = new Set<string>();
        do {
          const page = await this.withTimeout(this.remote.changedSince(kind, since, cursor));
          for (const doc of page.docs) {
            seen.add(doc.id);
            newest = Math.max(newest, doc.updatedAt.getTime());
            const res = await this.store.applyRemote(kind, doc);
            if (res === 'inserted' || res === 'replaced') r.pulled += 1;
            else if (res === 'merged') r.merged += 1;
            else if (res === 'conflict-copy') r.conflictCopies += 1;
          }
          cursor = page.cursor;
        } while (cursor);
        if (full) await this.store.pruneMissing(kind, seen);
        await this.store.setMeta(META_CURSOR(kind), String(newest));
      } catch (e) {
        if (isTransient(e)) return {...r, offline: true};
        return {...r, error: String((e as Error).message ?? e)};
      }
    }
    return r;
  }

  /** Forget the pull cursors so the next sync downloads everything again. */
  async resetCursors(): Promise<void> {
    for (const k of KINDS) await this.store.setMeta(META_CURSOR(k), '0');
  }
}

function add(a: SyncResult, b: SyncResult): SyncResult {
  return {
    pushed: a.pushed + b.pushed,
    deleted: a.deleted + b.deleted,
    pulled: a.pulled + b.pulled,
    merged: a.merged + b.merged,
    conflictCopies: a.conflictCopies + b.conflictCopies,
    requeued: a.requeued + b.requeued,
    failed: a.failed + b.failed,
    offline: a.offline || b.offline,
    error: b.error ?? a.error,
  };
}

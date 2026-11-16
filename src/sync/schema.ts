import type {Db} from './db';

/**
 * Local database schema. One generic `entities` table holds every synchronised record of every kind as JSON plus a few indexed
 * columns for the list queries; `outbox` is the queue of changes still to be pushed; `meta` stores sync cursors; `conflicts` logs
 * automatic conflict resolutions so the user can see them.
 *
 *   serverVersion : version of the document on the server as last seen (0 = never pushed)
 *   dirty         : 1 = local state differs from the server (an outbox entry exists)
 *   baseJson      : the server document as last seen (the base of a three-way merge)
 */
export const MIGRATIONS: string[] = [
  `CREATE TABLE entities (
     kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL,
     isDeleted INTEGER NOT NULL DEFAULT 0, isArchived INTEGER NOT NULL DEFAULT 0, isPinned INTEGER NOT NULL DEFAULT 0, isCompleted INTEGER NOT NULL DEFAULT 0,
     folderId TEXT, categoryId TEXT, status TEXT, priority TEXT, title TEXT,
     createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, deletedAt INTEGER, dueDate INTEGER, completedAt INTEGER,
     serverVersion INTEGER NOT NULL DEFAULT 0, dirty INTEGER NOT NULL DEFAULT 0, baseJson TEXT,
     PRIMARY KEY (kind, id)
   )`,
  `CREATE INDEX idx_entities_list ON entities(kind, isDeleted, updatedAt)`,
  `CREATE INDEX idx_entities_folder ON entities(kind, folderId)`,
  `CREATE INDEX idx_entities_category ON entities(kind, categoryId)`,
  `CREATE INDEX idx_entities_due ON entities(kind, isCompleted, dueDate)`,
  `CREATE TABLE outbox (
     kind TEXT NOT NULL, id TEXT NOT NULL, op TEXT NOT NULL, payload TEXT,
     attempts INTEGER NOT NULL DEFAULT 0, nextRetryAt INTEGER NOT NULL DEFAULT 0, lastError TEXT, createdAt INTEGER NOT NULL,
     PRIMARY KEY (kind, id)
   )`,
  `CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE conflicts (
     id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, entityId TEXT NOT NULL, copyId TEXT, fields TEXT, at INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0
   )`,
];

/** Applies the migrations that have not run yet (tracked with PRAGMA user_version). Safe to call on every start. */
export async function migrate(db: Db): Promise<void> {
  const [{user_version}] = await db.all<{user_version: number}>('PRAGMA user_version');
  if (user_version >= MIGRATIONS.length) return;
  await db.transaction(async tx => {
    for (let i = user_version; i < MIGRATIONS.length; i++) await tx.run(MIGRATIONS[i]);
    await tx.run(`PRAGMA user_version = ${MIGRATIONS.length}`);
  });
}

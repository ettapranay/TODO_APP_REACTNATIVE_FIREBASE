import {open} from '@op-engineering/op-sqlite';
import {createDb, type Db, type Driver, type Row} from './db';
import {migrate} from './schema';

/** Opens (and migrates) the SQLite database of one user. Each account has its own file, so accounts never see each other's data. */
export async function openUserDb(uid: string): Promise<Db> {
  const raw = open({name: `notestasks-${uid}.db`});
  const driver: Driver = {
    execute: async (sql, params) => (await raw.execute(sql, params)).rows as Row[],
    transaction: async fn => {
      await raw.transaction(async tx => {
        await fn(async (sql, params) => (await tx.execute(sql, params)).rows as Row[]);
      });
    },
  };
  const db = createDb(driver);
  await db.run('PRAGMA journal_mode = WAL');
  await db.run('PRAGMA foreign_keys = ON');
  await migrate(db);
  return db;
}

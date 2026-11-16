// Test-only SQLite driver backed by sql.js (WebAssembly): runs the app's real SQL in Jest without a device.
import initSqlJs from 'sql.js';
import {createDb, type Db, type Driver, type Row, type Scalar} from '../../src/sync/db';
import {migrate} from '../../src/sync/schema';

export async function createTestDb(): Promise<Db> {
  const SQL = await initSqlJs();
  const sdb = new SQL.Database();
  const run = (sql: string, params: Scalar[] = []): Row[] => {
    const stmt = sdb.prepare(sql);
    try {
      stmt.bind(params as never);
      const rows: Row[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject() as Row);
      return rows;
    } finally {
      stmt.free();
    }
  };
  const driver: Driver = {
    execute: async (sql, params) => run(sql, params),
    transaction: async fn => {
      sdb.run('BEGIN');
      try {
        await fn(async (sql, params) => run(sql, params));
        sdb.run('COMMIT');
      } catch (e) {
        sdb.run('ROLLBACK');
        throw e;
      }
    },
  };
  const db = createDb(driver);
  await migrate(db);
  return db;
}

// Minimal async SQL interface. The app uses op-sqlite (opSqliteDriver.ts); the unit tests use sql.js (same SQL, no device needed).
export type Scalar = string | number | null;
export type Row = Record<string, Scalar>;

export interface Db {
  all<T = Row>(sql: string, params?: Scalar[]): Promise<T[]>;
  run(sql: string, params?: Scalar[]): Promise<void>;
  /** Runs `fn` atomically: commits when it resolves, rolls everything back when it throws. */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

/** What a concrete SQLite binding has to provide. */
export interface Driver {
  execute(sql: string, params?: Scalar[]): Promise<Row[]>;
  /** Runs `fn` inside BEGIN/COMMIT (ROLLBACK on error); `exec` runs statements inside that transaction. */
  transaction(fn: (exec: (sql: string, params?: Scalar[]) => Promise<Row[]>) => Promise<void>): Promise<void>;
}

/**
 * Serialises every operation on the single connection: a transaction owns the connection until it finishes, so other queries can
 * never run "in the middle" of it. Errors do not break the queue.
 */
export function createDb(driver: Driver): Db {
  let tail: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
    const next = tail.then(job, job);
    tail = next.catch(() => undefined);
    return next;
  };
  return {
    all: <T = Row>(sql: string, params?: Scalar[]) => enqueue(() => driver.execute(sql, params)) as Promise<T[]>,
    run: async (sql, params) => void (await enqueue(() => driver.execute(sql, params))),
    transaction: <T>(fn: (tx: Db) => Promise<T>) =>
      enqueue(async () => {
        let result!: T;
        await driver.transaction(async exec => {
          const tx: Db = {
            all: <U = Row>(sql: string, params?: Scalar[]) => exec(sql, params) as Promise<U[]>,
            run: async (sql, params) => void (await exec(sql, params)),
            transaction: <U>(inner: (t: Db) => Promise<U>) => inner(tx), // already inside a transaction: join it
          };
          result = await fn(tx);
        });
        return result;
      }),
  };
}

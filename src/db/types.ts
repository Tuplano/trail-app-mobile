import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * The query methods our code uses, inside or outside a transaction. Functions
 * that are also called inside transactions (addTrackPoints, enqueue) take
 * this, so they accept both a Db and the `tx` of an open transaction.
 */
export type Tx = Pick<SQLiteDatabase, 'execAsync' | 'runAsync' | 'getFirstAsync' | 'getAllAsync'>;

/**
 * The app's database, as getDb() returns it. Functions take this instead of
 * opening the database themselves, so tests can pass an in-memory SQLite
 * database (see __tests__/test-db.ts) and run the real SQL.
 *
 * Every call waits for the ones before it, and a transaction counts as one
 * call (see take-turns.ts). So nothing else can slip into an open transaction
 * and be undone with it.
 *
 * Inside withTransactionAsync, use only the `tx` it hands you, also for the
 * helpers you call. NEVER use the outer `db` there: that call waits for the
 * transaction to end, the transaction waits for that call, and every later
 * query on the phone waits behind them forever. Lint reports it (see
 * eslint.config.js), but can't see into helpers. `tx` has no
 * withTransactionAsync, because SQLite can't nest transactions.
 *
 * expo-sqlite's withExclusiveTransactionAsync is left out on purpose: it runs
 * on a second connection, where `PRAGMA foreign_keys = ON` from
 * prepareDatabase() doesn't apply.
 */
export type Db = Tx & {
  withTransactionAsync(task: (tx: Tx) => Promise<void>): Promise<void>;
};

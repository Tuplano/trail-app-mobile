import type { SQLiteDatabase } from 'expo-sqlite';

import type { Db, Tx } from './types';

/** What we need from expo-sqlite's connection; tests pass a stand-in. */
export type Connection = Tx & Pick<SQLiteDatabase, 'withTransactionAsync'>;

/** Decides when a query runs, or refuses it. */
type RunQuery = <T>(query: () => Promise<T>) => Promise<T>;

/**
 * Makes everything that uses the connection wait for its turn, in the order
 * it was asked for. A whole transaction is one turn.
 *
 * expo-sqlite's transactions are a plain BEGIN and COMMIT on the connection,
 * so any other query sent meanwhile becomes part of them. A GPS point saved
 * during a hike download was undone when the download failed, although the
 * save had reported success. Reads wait too, so a screen never shows half of
 * a transaction that may still be undone.
 */
export function takeTurns(connection: Connection): Db {
  let lastTurn: Promise<unknown> = Promise.resolve();

  const inTurn: RunQuery = (work) => {
    const turn = lastTurn.then(work);
    // A failure is for whoever asked; the next one still gets its turn.
    lastTurn = turn.catch(() => {});
    return turn;
  };

  return {
    ...queryMethods(connection, inTurn),
    withTransactionAsync: (task) =>
      inTurn(() => connection.withTransactionAsync(() => runTask(connection, task))),
  };
}

/** Runs a transaction's callback with a `tx` that works only until the callback ends. */
async function runTask(connection: Connection, task: (tx: Tx) => Promise<void>): Promise<void> {
  let ended = false;
  const started: Promise<unknown>[] = [];
  const tx = queryMethods(connection, (query) => {
    if (ended) {
      return Promise.reject(
        new Error('This transaction has already ended. Is an await missing inside it?'),
      );
    }
    const result = query();
    started.push(result);
    return result;
  });

  try {
    await task(tx);
  } finally {
    ended = true;
    // A query nobody awaited must not still be running after COMMIT or ROLLBACK.
    await Promise.allSettled(started);
  }
}

/** The connection's query methods, each going through `run`. */
function queryMethods(connection: Connection, run: RunQuery): Tx {
  // any[]: expo-sqlite takes the params as one value or as separate arguments.
  return {
    execAsync: (source) => run(() => connection.execAsync(source)),
    runAsync: (source: string, ...params: any[]) =>
      run(() => connection.runAsync(source, ...params)),
    getFirstAsync: <T>(source: string, ...params: any[]) =>
      run(() => connection.getFirstAsync<T>(source, ...params)),
    getAllAsync: <T>(source: string, ...params: any[]) =>
      run(() => connection.getAllAsync<T>(source, ...params)),
  };
}

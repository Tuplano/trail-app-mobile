// Node's types only here, not app-wide: app code runs in React Native, not Node.
/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { setImmediate as nextTick } from 'node:timers/promises';

import { type Connection, takeTurns } from '../take-turns';
import type { Db } from '../types';

/**
 * For tests only: an in-memory SQLite database (Node's built-in one), wrapped
 * like the app's own in database.ts, so tests run the app's real SQL and take
 * turns the same way. Never import this from app code; Metro can't bundle
 * node:sqlite.
 */
export function createTestDb(): Db {
  return takeTurns(createTestConnection());
}

/**
 * The bare connection, with the same methods as expo-sqlite. Like there, a
 * query takes a moment, so others can be sent meanwhile, and a transaction is
 * a plain BEGIN and COMMIT that doesn't keep those others out.
 */
export function createTestConnection(): Connection {
  const raw = new DatabaseSync(':memory:');
  // expo-sqlite takes params as one array or as separate arguments.
  const bind = (args: unknown[]) =>
    (args.length === 1 && Array.isArray(args[0]) ? args[0] : args) as SQLInputValue[];

  const connection = {
    async execAsync(sql: string) {
      await nextTick();
      raw.exec(sql);
    },
    async runAsync(sql: string, ...args: unknown[]) {
      await nextTick();
      const result = raw.prepare(sql).run(...bind(args));
      return { lastInsertRowId: Number(result.lastInsertRowid), changes: Number(result.changes) };
    },
    async getFirstAsync(sql: string, ...args: unknown[]) {
      await nextTick();
      const row = raw.prepare(sql).get(...bind(args));
      return row ? { ...row } : null;
    },
    async getAllAsync(sql: string, ...args: unknown[]) {
      await nextTick();
      return raw
        .prepare(sql)
        .all(...bind(args))
        .map((row) => ({ ...row }));
    },
    // The same steps as expo-sqlite's SQLiteDatabase.withTransactionAsync. BEGIN
    // is inside the try, so when it fails because a transaction is already
    // open, the ROLLBACK undoes that other one.
    async withTransactionAsync(task: () => Promise<void>) {
      try {
        await connection.execAsync('BEGIN');
        await task();
        await connection.execAsync('COMMIT');
      } catch (error) {
        try {
          await connection.execAsync('ROLLBACK');
        } catch {
          // Nothing to undo; the first error is the one that matters.
        }
        throw error;
      }
    },
  };
  return connection as unknown as Connection;
}

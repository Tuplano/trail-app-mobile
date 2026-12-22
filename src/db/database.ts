import { openDatabaseAsync } from 'expo-sqlite';

import { prepareDatabase } from './migrations';
import { takeTurns } from './take-turns';
import type { Db } from './types';

const DATABASE_NAME = 'trail.db';

let opening: Promise<Db> | null = null;

/**
 * The app's one database connection, opened and migrated on first use.
 * A plain function rather than a React provider, because the background
 * location task (no React there) writes GPS points into it too. Everyone
 * shares it, so calls take turns (see take-turns.ts).
 */
export function getDb(): Promise<Db> {
  opening ??= openAndPrepare().catch((error: unknown) => {
    opening = null; // let the next call try again
    throw error;
  });
  return opening;
}

async function openAndPrepare(): Promise<Db> {
  const db = takeTurns(await openDatabaseAsync(DATABASE_NAME));
  await prepareDatabase(db);
  return db;
}

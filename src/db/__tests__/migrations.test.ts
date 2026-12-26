import { MIGRATIONS, migrate, prepareDatabase, SCHEMA_VERSION } from '../migrations';
import { getDueItems } from '../outbox';
import { deletePostEverywhere } from '../post-deletions';
import { createTestDb } from './test-db';
import type { Db } from '../types';

async function freshDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}

const version = async (db: Db) =>
  (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version;

const insertHike = (db: Db, id = 'h1', status = 'recording') =>
  db.runAsync(
    'INSERT INTO hikes (id, status, started_at, client_updated_at) VALUES (?, ?, 1, 1)',
    [id, status],
  );

const insertPoint = (db: Db, hikeId: string, seq: number, lat = 46.5) =>
  db.runAsync(
    'INSERT INTO track_points (hike_id, seq, recorded_at, lat, lng) VALUES (?, ?, 1, ?, 7.9)',
    [hikeId, seq, lat],
  );

/** The tables as read before upgrading (points second), with the column that migration 11 adds. */
const withHeading = ([hikes, points, ...rest]: unknown[][]) => [
  hikes,
  points.map((point) => ({ ...(point as object), heading_deg: null })),
  ...rest,
];

describe('migrate', () => {
  it('creates the tables and records the schema version', async () => {
    const db = await freshDb();
    expect(await version(db)).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(MIGRATIONS.length);

    const tables = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    expect(tables.map((t) => t.name)).toEqual([
      'hike_deletions',
      'hikes',
      'outbox',
      'post_deletions',
      'post_photos',
      'posts',
      'settings',
      'track_points',
    ]);
  });

  it('upgrades a version 1 database, keeping its hikes private', async () => {
    const db = createTestDb();
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await db.withTransactionAsync(async (tx) => {
      await tx.execAsync(MIGRATIONS[0]);
      await tx.execAsync('PRAGMA user_version = 1');
    });
    await insertHike(db, 'old', 'finished');

    await migrate(db);

    expect(await version(db)).toBe(SCHEMA_VERSION);
    expect(await db.getFirstAsync('SELECT visibility FROM hikes WHERE id = ?', ['old'])).toEqual({
      visibility: 'private',
    });
  });

  it('upgrades a version 8 database, keeping its hikes, posts and queue', async () => {
    const db = createTestDb();
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await db.withTransactionAsync(async (tx) => {
      for (const migration of MIGRATIONS.slice(0, 8)) await tx.execAsync(migration);
      await tx.execAsync('PRAGMA user_version = 8');
      await tx.execAsync(`
        INSERT INTO hikes (id, user_id, status, started_at, client_updated_at)
          VALUES ('h1', 'user-1', 'finished', 1, 1);
        INSERT INTO track_points (hike_id, seq, recorded_at, lat, lng) VALUES ('h1', 0, 1, 14, 121);
        INSERT INTO posts (id, hike_id, created_at) VALUES ('p1', 'h1', 1);
        INSERT INTO outbox (kind, entity_id, next_attempt_at, created_at)
          VALUES ('hike', 'h1', 0, 0), ('post', 'p1', 0, 0);
      `);
    });
    const tables = ['hikes', 'track_points', 'posts', 'outbox'];
    const read = () => Promise.all(tables.map((t) => db.getAllAsync(`SELECT * FROM ${t}`)));
    const before = await read();

    await migrate(db);

    expect(await version(db)).toBe(SCHEMA_VERSION);
    expect(await read()).toEqual(withHeading(before));
    expect(await db.getAllAsync('SELECT * FROM hike_deletions')).toEqual([]);
    // The queue still knows whose items these are.
    expect((await getDueItems(db, 'user-1')).map((i) => i.kind)).toEqual(['hike', 'post']);
  });

  it('upgrades a version 9 database, keeping its hikes, posts, queue and deletions', async () => {
    const db = createTestDb();
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await db.withTransactionAsync(async (tx) => {
      for (const migration of MIGRATIONS.slice(0, 9)) await tx.execAsync(migration);
      await tx.execAsync('PRAGMA user_version = 9');
      await tx.execAsync(`
        INSERT INTO hikes (id, user_id, status, started_at, client_updated_at, server_post_id)
          VALUES ('h1', 'user-1', 'finished', 1, 1, NULL), ('h2', 'user-1', 'finished', 2, 2, 'p2');
        INSERT INTO track_points (hike_id, seq, recorded_at, lat, lng) VALUES ('h1', 0, 1, 14, 121);
        INSERT INTO posts (id, hike_id, created_at) VALUES ('p1', 'h1', 1);
        INSERT INTO post_photos (id, post_id, position, file_uri, content_type, size_bytes)
          VALUES ('ph1', 'p1', 0, 'file:///p.jpg', 'image/jpeg', 1);
        INSERT INTO hike_deletions (hike_id, user_id, deleted_at) VALUES ('h0', 'user-1', 1);
        INSERT INTO outbox (kind, entity_id, next_attempt_at, created_at)
          VALUES ('hike', 'h1', 0, 0), ('post', 'p1', 0, 0), ('hike_delete', 'h0', 0, 0);
      `);
    });
    const tables = ['hikes', 'track_points', 'posts', 'post_photos', 'outbox', 'hike_deletions'];
    const read = () => Promise.all(tables.map((t) => db.getAllAsync(`SELECT * FROM ${t}`)));
    const before = await read();

    await migrate(db);

    expect(await version(db)).toBe(SCHEMA_VERSION);
    expect(await read()).toEqual(withHeading(before));
    expect(await db.getAllAsync('SELECT * FROM post_deletions')).toEqual([]);
    expect((await getDueItems(db, 'user-1')).map((i) => i.kind)).toEqual([
      'hike',
      'post',
      'hike_delete',
    ]);
    // And the new table works on it.
    expect(await deletePostEverywhere(db, 'user-1', { hikeId: 'h1' })).toEqual(['file:///p.jpg']);
    expect(await deletePostEverywhere(db, 'user-1', { hikeId: 'h2' })).toEqual([]);
  });

  it('upgrades a version 10 database, keeping its points, without a heading', async () => {
    const db = createTestDb();
    await db.withTransactionAsync(async (tx) => {
      for (const migration of MIGRATIONS.slice(0, 10)) await tx.execAsync(migration);
      await tx.execAsync('PRAGMA user_version = 10');
    });
    await insertHike(db);
    await insertPoint(db, 'h1', 0);
    await insertPoint(db, 'h1', 1);
    const before = await db.getAllAsync<object>('SELECT * FROM track_points ORDER BY seq');

    await migrate(db);

    expect(await version(db)).toBe(SCHEMA_VERSION);
    expect(await db.getAllAsync('SELECT * FROM track_points ORDER BY seq')).toEqual(
      before.map((point) => ({ ...point, heading_deg: null })),
    );
  });

  it('does nothing when already up to date', async () => {
    const db = await freshDb();
    await insertHike(db);
    await migrate(db);
    expect(await version(db)).toBe(SCHEMA_VERSION);
    expect(await db.getAllAsync('SELECT id FROM hikes')).toHaveLength(1);
  });

  it('refuses a database made by a newer version of the app', async () => {
    const db = createTestDb();
    await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
    await expect(migrate(db)).rejects.toThrow(/newer than this app/);
  });
});

describe('schema rules', () => {
  it('rejects points for a hike that does not exist', async () => {
    const db = await freshDb();
    await expect(insertPoint(db, 'missing', 0)).rejects.toThrow(/FOREIGN KEY/);
  });

  it('deletes a hike’s points with the hike', async () => {
    const db = await freshDb();
    await insertHike(db);
    await insertPoint(db, 'h1', 0);
    await insertPoint(db, 'h1', 1);
    await db.runAsync('DELETE FROM hikes WHERE id = ?', ['h1']);
    expect(await db.getAllAsync('SELECT seq FROM track_points')).toHaveLength(0);
  });

  it('allows each seq once per hike', async () => {
    const db = await freshDb();
    await insertHike(db);
    await insertPoint(db, 'h1', 0);
    await expect(insertPoint(db, 'h1', 0)).rejects.toThrow(/UNIQUE|PRIMARY KEY/);
  });

  it('rejects unknown statuses and impossible coordinates', async () => {
    const db = await freshDb();
    await expect(insertHike(db, 'h2', 'walking')).rejects.toThrow(/CHECK/);
    await insertHike(db);
    await expect(insertPoint(db, 'h1', 0, 91)).rejects.toThrow(/CHECK/);
  });

  it('queues each thing in the outbox once', async () => {
    const db = await freshDb();
    const enqueue = () =>
      db.runAsync(
        "INSERT INTO outbox (kind, entity_id, next_attempt_at, created_at) VALUES ('hike', 'h1', 0, 0)",
      );
    await enqueue();
    await expect(enqueue()).rejects.toThrow(/UNIQUE/);
  });
});

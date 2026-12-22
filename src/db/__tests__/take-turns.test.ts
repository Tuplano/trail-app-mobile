import type { LocationObject } from 'expo-location';

import { saveLocations } from '@/tracking/save-locations';

import { wipeAccountData } from '../account-data';
import {
  createHike,
  createImportedHike,
  type DownloadedHikeInput,
  getHike,
  listHikeIds,
  saveDownloadedHike,
} from '../hikes';
import { prepareDatabase } from '../migrations';
import { countPending } from '../outbox';
import { createPost, getPostForHike } from '../posts';
import { getSettings, setSetting } from '../settings';
import { takeTurns } from '../take-turns';
import { addTrackPoints, countTrackPoints, getTrackPoints, type NewTrackPoint } from '../track-points';
import type { Db, Tx } from '../types';
import { createTestConnection, createTestDb } from './test-db';

/** The account that is recording, and another one on the same phone. */
const USER = 'user-1';
const OTHER = 'user-2';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));

const point = (recordedAt: number, lat = 14.6): NewTrackPoint => ({ recordedAt, lat, lng: 121 });

/** A fix as expo-location hands it to the background task. */
const fix = (timestamp: number) =>
  ({
    timestamp,
    coords: { latitude: 14.6 + timestamp / 1e8, longitude: 121, altitude: 50, accuracy: 5, speed: 1 },
  }) as LocationObject;

const downloaded = (id: string, points: NewTrackPoint[], userId = USER): DownloadedHikeInput => ({
  id,
  userId,
  title: null,
  source: 'recorded',
  visibility: 'private',
  startedAt: 1,
  endedAt: 2,
  clientUpdatedAt: 2,
  stats: { distanceM: 0, elevationGainM: 0, movingTimeS: 0 },
  statsSource: 'server',
  serverPostId: null,
  points,
});

/** A phone with one hike being recorded. */
async function recordingPhone(): Promise<{ db: Db; hikeId: string }> {
  const db = createTestDb();
  await prepareDatabase(db);
  const hike = await createHike(db, USER, 1000);
  return { db, hikeId: hike.id };
}

/** Long enough for any query that isn't kept waiting to finish. */
async function aWhile() {
  for (let i = 0; i < 50; i++) await new Promise((resolve) => setImmediate(resolve));
}

/**
 * A transaction that has written a setting and stays open until `finish()`,
 * or `finish(error)` to make it fail.
 */
async function openTransaction(db: Db) {
  let finish!: (error?: Error) => void;
  const gate = new Promise<void>((resolve, reject) => {
    finish = (error) => (error ? reject(error) : resolve());
  });
  let opened!: () => void;
  const isOpen = new Promise<void>((resolve) => (opened = resolve));
  const done = db.withTransactionAsync(async (tx) => {
    await tx.runAsync("INSERT INTO settings (key, value) VALUES ('units', 'imperial')");
    opened();
    await gate;
    await tx.runAsync("INSERT INTO settings (key, value) VALUES ('appearance', 'light')");
  });
  done.catch(() => {}); // each test looks at `done` itself, later
  await isOpen;
  return { done, finish };
}

describe('a save during a transaction', () => {
  it('stays saved when the transaction fails', async () => {
    const { db, hikeId } = await recordingPhone();
    const { done, finish } = await openTransaction(db);

    const save = addTrackPoints(db, hikeId, [point(1500)]);
    await aWhile();
    finish(new Error('download broke'));

    await expect(done).rejects.toThrow('download broke');
    await save;
    expect(await countTrackPoints(db, hikeId)).toBe(1);
    expect((await getSettings(db)).units).toBe('metric'); // the transaction's own write is undone
  });

  it('stays saved when the transaction succeeds, and so does the transaction', async () => {
    const { db, hikeId } = await recordingPhone();
    const { done, finish } = await openTransaction(db);

    const save = addTrackPoints(db, hikeId, [point(1500)]);
    await aWhile();
    finish();

    await Promise.all([done, save]);
    expect(await countTrackPoints(db, hikeId)).toBe(1);
    expect(await getSettings(db)).toMatchObject({ units: 'imperial', appearance: 'light' });
  });

  it('keeps every batch of GPS fixes, in order, when a transaction fails', async () => {
    const { db, hikeId } = await recordingPhone();
    const { done, finish } = await openTransaction(db);

    const saves = [2000, 7000, 12_000].map((at) => saveLocations(db, [fix(at), fix(at + 1000)]));
    await aWhile();
    finish(new Error('download broke'));

    await expect(done).rejects.toThrow('download broke');
    expect((await Promise.all(saves)).map((result) => result.saved)).toEqual([2, 2, 2]);
    const points = await getTrackPoints(db, hikeId);
    expect(points.map((p) => [p.seq, p.recordedAt])).toEqual([
      [0, 2000],
      [1, 3000],
      [2, 7000],
      [3, 8000],
      [4, 12_000],
      [5, 13_000],
    ]);
    expect((await getHike(db, hikeId))?.distanceM).toBeGreaterThan(0);
  });
});

describe('overlapping transactions', () => {
  const write = (db: Db, key: string, error?: Error) =>
    db.withTransactionAsync(async (tx) => {
      await tx.runAsync('INSERT INTO settings (key, value) VALUES (?, ?)', [key, 'x']);
      await tx.runAsync('UPDATE settings SET value = ? WHERE key = ?', ['done', key]);
      if (error) throw error;
    });
  const keys = async (db: Db) =>
    (await db.getAllAsync<{ key: string }>('SELECT key FROM settings ORDER BY key')).map((r) => r.key);

  it('both commit', async () => {
    const { db } = await recordingPhone();
    await Promise.all([write(db, 'first'), write(db, 'second')]);
    expect(await keys(db)).toEqual(['first', 'second']);
  });

  it.each([
    ['first', 'second'],
    ['second', 'first'],
  ])('when the %s fails, the %s stays', async (failing, staying) => {
    const { db } = await recordingPhone();
    const error = new Error('broke');
    const results = await Promise.allSettled(
      ['first', 'second'].map((key) => write(db, key, key === failing ? error : undefined)),
    );
    expect(results.filter((r) => r.status === 'rejected')).toEqual([
      { status: 'rejected', reason: error },
    ]);
    expect(await keys(db)).toEqual([staying]);
  });
});

describe('order', () => {
  it('a read asked for during a transaction sees all of it, or nothing', async () => {
    for (const error of [undefined, new Error('broke')]) {
      const { db } = await recordingPhone();
      const { done, finish } = await openTransaction(db);

      const read = getSettings(db);
      await aWhile();
      finish(error);

      await done.catch(() => {});
      expect(await read).toMatchObject(
        error
          ? { units: 'metric', appearance: 'dark' }
          : { units: 'imperial', appearance: 'light' },
      );
    }
  });

  it('runs calls in the order asked, with nothing inside a transaction but its own', async () => {
    const connection = createTestConnection();
    const ran: string[] = [];
    const run = connection.execAsync;
    connection.execAsync = (sql) => {
      ran.push(sql);
      return run(sql);
    };
    const db = takeTurns(connection);

    await Promise.all([
      db.execAsync('SELECT 1'),
      db.withTransactionAsync(async (tx) => {
        await tx.execAsync('SELECT 2');
        await tx.execAsync('SELECT 3');
      }),
      db.execAsync('SELECT 4'),
      db.withTransactionAsync((tx) => tx.execAsync('SELECT 5')),
      db.execAsync('SELECT 6'),
    ]);

    expect(ran).toEqual([
      'SELECT 1',
      ...['BEGIN', 'SELECT 2', 'SELECT 3', 'COMMIT'],
      'SELECT 4',
      ...['BEGIN', 'SELECT 5', 'COMMIT'],
      'SELECT 6',
    ]);
  });

  it('a failing query is only its own caller’s problem', async () => {
    const { db } = await recordingPhone();
    const results = await Promise.allSettled([
      setSetting(db, 'units', 'imperial'),
      db.runAsync('INSERT INTO nowhere VALUES (1)'),
      db.getAllAsync('not even SQL'),
      setSetting(db, 'appearance', 'light'),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'rejected', 'fulfilled']);
    expect(await getSettings(db)).toMatchObject({ units: 'imperial', appearance: 'light' });
  });
});

describe('recording while the app does something else', () => {
  /** Saves fixes one batch after another, as GPS does, until `work` settles. */
  async function recordDuring(db: Db, work: Promise<unknown>): Promise<number> {
    let busy = true;
    const settled = work.then(
      () => (busy = false),
      () => (busy = false),
    );
    let saved = 0;
    for (let at = 2000; busy || saved < 3; at += 1000) {
      saved += (await saveLocations(db, [fix(at)])).saved;
    }
    await settled;
    return saved;
  }

  it('keeps all points when a download fails on its last points', async () => {
    const { db, hikeId } = await recordingPhone();
    const points = Array.from({ length: 1200 }, (_, i) => point(i));
    points.push(point(1200, 999)); // no such latitude: the table refuses it

    const download = saveDownloadedHike(db, downloaded('bad', points));
    const saved = await recordDuring(db, download);

    await expect(download).rejects.toThrow(/CHECK/);
    expect(await countTrackPoints(db, hikeId)).toBe(saved);
    expect(await listHikeIds(db)).toEqual(new Set([hikeId]));
  });

  it('keeps all points when a download turns out to be on the phone already', async () => {
    const { db, hikeId } = await recordingPhone();
    await saveDownloadedHike(db, downloaded('same', [point(1), point(2)]));

    const again = saveDownloadedHike(db, downloaded('same', [point(3)]));
    const save = saveLocations(db, [fix(2000)]);

    await expect(again).rejects.toThrow(/UNIQUE/);
    expect((await save).saved).toBe(1);
    expect(await countTrackPoints(db, hikeId)).toBe(1);
    expect(await countTrackPoints(db, 'same')).toBe(2);
  });

  it('keeps all points when a post fails, and next to one that succeeds', async () => {
    const { db, hikeId } = await recordingPhone();
    await saveDownloadedHike(db, downloaded('done', [point(1)]));
    const photo = { id: 'p', fileUri: 'file:///p.jpg', contentType: 'image/jpeg', sizeBytes: 1 } as const;
    const post = { hikeId: 'done', caption: null, visibility: 'public' } as const;

    const bad = createPost(db, { ...post, photos: [photo, photo] }); // the same photo id twice
    const good = createPost(db, { ...post, photos: [photo] });
    const saved = await recordDuring(db, Promise.allSettled([bad, good]));

    await expect(bad).rejects.toThrow(/UNIQUE/);
    const postId = await good;
    expect(await countTrackPoints(db, hikeId)).toBe(saved);
    expect((await getPostForHike(db, 'done'))?.id).toBe(postId);
    expect(await countPending(db, USER)).toBe(1);
  });

  it('keeps all points while another account is wiped', async () => {
    const { db, hikeId } = await recordingPhone();
    await saveDownloadedHike(db, downloaded('theirs', [point(1)], OTHER));

    const wipe = wipeAccountData(db, OTHER);
    const saved = await recordDuring(db, wipe);

    expect(await wipe).toEqual([]);
    expect(await countTrackPoints(db, hikeId)).toBe(saved);
    expect(await listHikeIds(db)).toEqual(new Set([hikeId]));
  });

  it('keeps an import and the points recorded during it apart', async () => {
    const { db, hikeId } = await recordingPhone();
    const points = Array.from({ length: 1200 }, (_, i) => point(i));

    const { source: _, ...input } = downloaded('imported', points);
    const importing = createImportedHike(db, { ...input, fileUri: 'file:///a.gpx' });
    const saved = await recordDuring(db, importing);

    expect((await importing).id).toBe('imported');
    expect(await countTrackPoints(db, 'imported')).toBe(1200);
    expect(await countTrackPoints(db, hikeId)).toBe(saved);
  });
});

describe('the transaction’s own tx', () => {
  it('is refused after the transaction ended', async () => {
    const { db } = await recordingPhone();
    let kept!: Tx;
    await db.withTransactionAsync(async (tx) => {
      kept = tx;
    });
    await expect(kept.runAsync('DELETE FROM hikes')).rejects.toThrow(/already ended/);
    await expect(kept.getFirstAsync('SELECT 1')).rejects.toThrow(/already ended/);
    expect((await listHikeIds(db)).size).toBe(1);
  });

  it('undoes a query that was still running when the callback failed', async () => {
    const connection = createTestConnection();
    const run = connection.runAsync;
    connection.runAsync = async (sql: string, ...params: any[]) => {
      await aWhile(); // a slow write: without waiting for it, ROLLBACK would come first
      return run(sql, ...params);
    };
    const db = takeTurns(connection);
    await prepareDatabase(db);
    const failed = db.withTransactionAsync(async (tx) => {
      void tx.runAsync("INSERT INTO settings (key, value) VALUES ('units', 'imperial')");
      throw new Error('broke');
    });
    await expect(failed).rejects.toThrow('broke');
    await aWhile();
    expect((await getSettings(db)).units).toBe('metric');
  });

  it('cannot start a transaction of its own', async () => {
    const { db } = await recordingPhone();
    await db.withTransactionAsync(async (tx) => {
      // @ts-expect-error -- SQLite can't nest transactions, so tx doesn't offer it.
      expect(tx.withTransactionAsync).toBeUndefined();
    });
  });

  it('still enforces foreign keys, and deletes points with their hike', async () => {
    const { db, hikeId } = await recordingPhone();
    await addTrackPoints(db, hikeId, [point(1500)]);

    await expect(
      db.withTransactionAsync((tx) => addTrackPoints(tx, 'missing', [point(1)])),
    ).rejects.toThrow(/FOREIGN KEY/);

    await db.withTransactionAsync(async (tx) => {
      await tx.runAsync('DELETE FROM hikes WHERE id = ?', [hikeId]);
    });
    expect(await countTrackPoints(db, hikeId)).toBe(0);
  });
});

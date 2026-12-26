import { createHike, getHike, setSyncStatus, type SyncStatus } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import { createTestDb } from '@/db/__tests__/test-db';
import { enqueue } from '@/db/outbox';
import { addTrackPoints, getTrackPath, getTrackPoints } from '@/db/track-points';
import type { Db } from '@/db/types';

import { finishHike } from '../finish-hike';
import { computeStats } from '../hike-stats';
import { saveFinishedHike } from '../save-hike';
import { recordTrip, walk } from './simulated-track';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) =>
    new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));

/** More than 500 points, so more than one upload page. */
const RAW = recordTrip(walk(5000), 1).slice(0, 700);
const allPoints = (db: Db, id: string) => getTrackPoints(db, id, 0, 10_000);

async function finishedHike(db: Db) {
  const { id } = await createHike(db, 'user-1', RAW[0].recordedAt);
  await addTrackPoints(db, id, RAW);
  await finishHike(db, id, RAW[699].recordedAt + 5000);
  return id;
}

let db: Db;
let id: string;
beforeEach(async () => {
  db = createTestDb();
  await prepareDatabase(db);
  id = await finishedHike(db);
});

it('saves only the name when nothing is left out', async () => {
  const before = await getHike(db, id);
  const points = await allPoints(db, id);
  expect(await saveFinishedHike(db, id, 'Ridge')).toBe('saved');
  expect(await getHike(db, id)).toEqual({
    ...before,
    title: 'Ridge',
    clientUpdatedAt: expect.any(Number),
  });
  expect(await allPoints(db, id)).toEqual(points);
});

it.each([
  ['start', 50, 699],
  ['end', 0, 649],
  ['start and end', 20, 659],
  ['most of it', 600, 699],
])('leaves out the %s', async (_name, from, to) => {
  const other = await finishedHike(db);
  const otherBefore = { hike: await getHike(db, other), points: await allPoints(db, other) };
  const before = await getHike(db, id);
  const points = await allPoints(db, id);

  expect(await saveFinishedHike(db, id, 'Ridge', { from, to })).toBe('saved');

  // The same points, not smoothed again, numbered from 0 without gaps.
  const kept = await allPoints(db, id);
  expect(kept).toEqual(points.slice(from, to + 1).map((p, seq) => ({ ...p, seq })));
  const hike = (await getHike(db, id))!;
  const stats = computeStats(await getTrackPath(db, id));
  expect(hike).toMatchObject({
    title: 'Ridge',
    status: 'finished',
    syncStatus: 'pending',
    startedAt: kept[0].recordedAt,
    endedAt: kept.at(-1)!.recordedAt,
    distanceM: stats.distanceM,
    elevationGainM: stats.elevationGainM,
    movingTimeS: stats.movingTimeS,
  });
  expect(hike.clientUpdatedAt).toBeGreaterThan(before!.clientUpdatedAt);
  expect({ hike: await getHike(db, other), points: await allPoints(db, other) }).toEqual(
    otherBefore,
  );
});

it('changes nothing at all when it fails halfway', async () => {
  const before = { hike: await getHike(db, id), points: await allPoints(db, id) };
  const failing: Db = {
    ...db,
    withTransactionAsync: (task) =>
      db.withTransactionAsync((tx) =>
        task({
          ...tx,
          runAsync: ((sql: string, params: never[]) =>
            sql.includes('SET started_at')
              ? Promise.reject(new Error('disk full'))
              : tx.runAsync(sql, params)) as typeof tx.runAsync,
        }),
      ),
  };
  await expect(saveFinishedHike(failing, id, 'Ridge', { from: 9, to: 99 })).rejects.toThrow(
    'disk full',
  );
  expect({ hike: await getHike(db, id), points: await allPoints(db, id) }).toEqual(before);
});

describe('keeps the whole track, and saves the name,', () => {
  async function expectKept(range = { from: 50, to: 699 }) {
    const points = await allPoints(db, id);
    expect(await saveFinishedHike(db, id, 'Ridge', range)).toBe('ride-kept');
    expect((await getHike(db, id))?.title).toBe('Ridge');
    expect(await allPoints(db, id)).toEqual(points);
  }

  it('when it is queued for upload', async () => {
    await enqueue(db, 'hike', id);
    await expectKept();
  });

  it.each<SyncStatus>(['syncing', 'synced', 'failed'])('when its upload is %s', async (status) => {
    await setSyncStatus(db, id, status);
    await expectKept();
  });

  it("when the range doesn't fit the track", async () => {
    await expectKept({ from: 50, to: 700 });
  });
});

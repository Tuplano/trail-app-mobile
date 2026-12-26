import { createHike, getHike, getUnfinishedHikes, setHikeStatus } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import { createTestDb } from '@/db/__tests__/test-db';
import { addTrackPoints, getTrackPath } from '@/db/track-points';

import { computeStats } from '../hike-stats';
import { findHikeToRestore } from '../restore-recording';

/** The signed-in account in these tests: hikes and posts belong to an account. */
const USER = 'user-1';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));

async function freshDb() {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}

/** A point ~11 m further north per step, 10 s apart. */
const point = (step: number, start = 1_000_000) => ({
  recordedAt: start + step * 10_000,
  lat: 14.6 + step * 0.0001,
  lng: 121.0,
  altitudeM: 100,
  accuracyM: 5,
});

describe('findHikeToRestore', () => {
  it('is null when every hike is finished', async () => {
    const db = await freshDb();
    expect(await findHikeToRestore(db, USER)).toBeNull();

    const { id } = await createHike(db, USER);
    await setHikeStatus(db, id, 'finished');
    expect(await findHikeToRestore(db, USER)).toBeNull();
  });

  it('returns the unfinished hike with its path and stats', async () => {
    const db = await freshDb();
    const { id, startedAt } = await createHike(db, USER, 1_000_000);
    await addTrackPoints(db, id, [point(0), point(1), point(2)]);
    await setHikeStatus(db, id, 'paused');

    const hike = await findHikeToRestore(db, USER);
    expect(hike).toMatchObject({ id, status: 'paused', startedAt });
    expect(hike!.path).toHaveLength(3);
    expect(hike!.stats.pointCount).toBe(3);
    expect(hike!.stats.distanceM).toBeCloseTo(22.2, 0);
  });

  it('smooths what it shows and leaves the saved points raw; a stale hike is saved smoothed', async () => {
    const db = await freshDb();
    const zigzag = (start: number) =>
      Array.from({ length: 20 }, (_, i) => ({
        ...point(i, start),
        lng: 121 + (i % 2) * 0.00005,
      }));
    const stale = await createHike(db, USER, 1_000_000);
    await addTrackPoints(db, stale.id, zigzag(1_000_000));
    const current = await createHike(db, USER, 3_000_000);
    await addTrackPoints(db, current.id, zigzag(3_000_000));
    const raw = await getTrackPath(db, current.id);

    const shown = await findHikeToRestore(db, USER);

    expect(await getTrackPath(db, current.id)).toEqual(raw);
    expect(shown!.stats.distanceM).toBeLessThan(computeStats(raw).distanceM - 5);

    // The same walk, so the same smoothed numbers, now for good.
    const saved = await getTrackPath(db, stale.id);
    const { distanceM } = (await getHike(db, stale.id))!;
    expect(distanceM).toBeCloseTo(shown!.stats.distanceM, 6);
    expect(distanceM).toBe(computeStats(saved).distanceM);
    await findHikeToRestore(db, USER); // the next launch
    expect(await getTrackPath(db, stale.id)).toEqual(saved);
  });

  it('finishes older unfinished hikes left by crashes, ending at their last point', async () => {
    const db = await freshDb();
    const oldWithPoints = await createHike(db, USER, 1_000_000);
    await addTrackPoints(db, oldWithPoints.id, [point(0), point(1)]);
    const oldEmpty = await createHike(db, USER, 2_000_000);
    const newest = await createHike(db, USER, 3_000_000);

    expect((await findHikeToRestore(db, USER))?.id).toBe(newest.id);

    expect(await getHike(db, oldWithPoints.id)).toMatchObject({
      status: 'finished',
      endedAt: point(1).recordedAt,
    });
    expect(await getHike(db, oldEmpty.id)).toMatchObject({ status: 'finished', endedAt: 2_000_000 });
    expect((await getUnfinishedHikes(db, USER)).map((h) => h.id)).toEqual([newest.id]);
  });
});

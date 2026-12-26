import type { LocationObject } from 'expo-location';

import { createHike, getHike, setHikeStatus } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import { createTestDb } from '@/db/__tests__/test-db';
import { getRecordedPath, getTrackPoints } from '@/db/track-points';
import type { Db } from '@/db/types';

import { finishHike } from '../finish-hike';
import { saveLocations, toTrackPoint } from '../save-locations';

/** The signed-in account in these tests: hikes and posts belong to an account. */
const USER = 'user-1';

/** How many points a call saved. */
const saved = async (db: Db, locations: LocationObject[]) =>
  (await saveLocations(db, locations)).saved;

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));

async function freshDb() {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}

/** A fix walking north at a hiker's pace: each second of `timestamp` is ~1.1 m further along. */
function fix(timestamp: number, coords: Partial<LocationObject['coords']> = {}): LocationObject {
  return {
    timestamp,
    coords: {
      latitude: 14.6 + timestamp / 1e8,
      longitude: 121.0,
      altitude: 50,
      accuracy: 5,
      altitudeAccuracy: 3,
      heading: 0,
      speed: 1.2,
      ...coords,
    },
  };
}

describe('toTrackPoint', () => {
  it('maps an expo-location fix to a track point', () => {
    expect(toTrackPoint(fix(0))).toEqual({
      recordedAt: 0,
      lat: 14.6,
      lng: 121.0,
      altitudeM: 50,
      accuracyM: 5,
      speedMps: 1.2,
      pressureHpa: null, // no barometer readings
      headingDeg: null, // 0 is Android's "unknown"
    });
  });

  it('keeps a heading the phone knows, and only that', () => {
    const headingOf = (heading: number | null) => toTrackPoint(fix(0, { heading })).headingDeg;
    expect(headingOf(87.5)).toBe(87.5);
    expect(headingOf(359.9)).toBe(359.9);
    for (const unknown of [0, -1, NaN, 360, 400, null]) expect(headingOf(unknown)).toBeNull();
  });

  it('adds the air pressure read closest to the fix', () => {
    const readings = [
      { at: 9_000, hPa: 1001.0 },
      { at: 10_400, hPa: 1000.9 },
    ];
    expect(toTrackPoint(fix(10_000), readings).pressureHpa).toBe(1000.9);
  });

  it('stores unknown values as null, including a speed of -1', () => {
    expect(toTrackPoint(fix(1000, { altitude: null, accuracy: null, speed: -1 }))).toMatchObject({
      altitudeM: null,
      accuracyM: null,
      speedMps: null,
    });
  });
});

describe('saveLocations', () => {
  it("saves the phone's heading for smoothing", async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER, 500);
    await saveLocations(db, [fix(1000, { heading: 42 }), fix(2000, { heading: -1 })]);
    expect((await getRecordedPath(db, id)).map((p) => p.headingDeg)).toEqual([42, null]);
  });

  it("saves each fix with the barometer's air pressure, when one was read near it", async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER, 500);
    // Readings stopped after 3 s (e.g. the sensor paused): later fixes get none.
    const readings = [
      { at: 1000, hPa: 900.4 },
      { at: 2000, hPa: 900.3 },
      { at: 3000, hPa: 900.2 },
    ];

    await saveLocations(db, [fix(1000), fix(2900), fix(60_000)], readings);

    expect((await getTrackPoints(db, id)).map((p) => p.pressureHpa)).toEqual([900.4, 900.2, null]);
  });

  it('saves fixes to the recording hike, oldest first', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER, 500);

    // The OS can deliver a batch out of order.
    expect(await saved(db, [fix(3000), fix(1000), fix(2000)])).toBe(3);
    expect(await saved(db, [fix(4000)])).toBe(1);

    const points = await getTrackPoints(db, id);
    expect(points.map((p) => [p.seq, p.recordedAt])).toEqual([
      [0, 1000],
      [1, 2000],
      [2, 3000],
      [3, 4000],
    ]);
  });

  it('drops fixes that arrive while no hike is recording', async () => {
    const db = await freshDb();
    expect(await saved(db, [fix(1000)])).toBe(0);

    const { id } = await createHike(db, USER, 500);
    await setHikeStatus(db, id, 'paused');
    expect(await saved(db, [fix(2000)])).toBe(0);
    expect(await getTrackPoints(db, id)).toEqual([]);
  });

  it('drops stale fixes from before the hike started', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER, 10_000);

    // Android's "last known position", 9 minutes old, arrives with a fresh fix.
    expect(await saved(db, [fix(10_000 - 9 * 60_000), fix(12_000)])).toBe(1);
    expect(await saved(db, [fix(5_000)])).toBe(0);

    const points = await getTrackPoints(db, id);
    expect(points.map((p) => [p.seq, p.recordedAt])).toEqual([[0, 12_000]]);
  });

  it('saves every fix, and leaves wobble and bad fixes to the shared rules', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER, 500);

    // Standing still, then an inaccurate fix: all saved, none adds distance.
    const standingStill = (t: number) => fix(t, { latitude: 14.6, longitude: 121.0 });
    expect(await saved(db, [standingStill(1000), standingStill(2000)])).toBe(2);
    const result = await saveLocations(db, [standingStill(3000), fix(6000, { latitude: 14.6, accuracy: 80 })]);
    expect(result.saved).toBe(2);
    expect(result.stats).toMatchObject({ pointCount: 4, distanceM: 0 });

    expect((await getTrackPoints(db, id)).map((p) => p.recordedAt)).toEqual([1000, 2000, 3000, 6000]);
  });

  it("doesn't save a fix twice, or one older than the last saved", async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER, 500);

    expect(await saved(db, [fix(1000), fix(2000)])).toBe(2);
    expect(await saved(db, [fix(2000), fix(1500), fix(3000)])).toBe(1);
    expect((await getTrackPoints(db, id)).map((p) => p.recordedAt)).toEqual([1000, 2000, 3000]);
  });

  it("updates the hike's stats with each saved batch", async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER, 500);

    // 10 s apart: ~11 m each, a walking pace.
    const first = await saveLocations(db, [fix(10_000), fix(20_000)]);
    expect(first.stats).toMatchObject({ pointCount: 2 });
    expect(first.stats!.distanceM).toBeCloseTo(11.1, 0);

    const second = await saveLocations(db, [fix(30_000)]);
    expect(second.stats!.distanceM).toBeCloseTo(22.2, 0);
    expect((await getHike(db, id))!.distanceM).toBeCloseTo(22.2, 0);

    // The whole path comes back too, for the live map.
    expect(second.path!.map((p) => p.recordedAt)).toEqual([10_000, 20_000, 30_000]);

    // Nothing saved, nothing recomputed.
    expect(await saveLocations(db, [fix(30_000)])).toEqual({
      saved: 0,
      hikeId: null,
      userId: null,
      stats: null,
      path: null,
    });
  });

  /** Saves `late`, letting `meanwhile` run just before the first query `at` matches. */
  async function saveWhile(
    db: Db,
    late: LocationObject[],
    at: RegExp,
    meanwhile: () => Promise<unknown>,
  ) {
    let ran = false;
    const first = async (sql: string) => {
      if (ran || !at.test(sql)) return;
      ran = true;
      await meanwhile();
    };
    const slowed = {
      ...db,
      getAllAsync: async (sql: string, ...params: never[]) => {
        await first(sql);
        return db.getAllAsync(sql, ...params);
      },
      runAsync: async (sql: string, ...params: never[]) => {
        await first(sql);
        return db.runAsync(sql, ...params);
      },
      withTransactionAsync: async (task: never) => {
        await first('BEGIN');
        return db.withTransactionAsync(task);
      },
    } as Db;
    const result = await saveLocations(slowed, late);
    expect(ran).toBe(true);
    return result;
  }

  it.each([
    ['before its fixes are saved', /BEGIN/, 4],
    ['before its stats are worked out', /FROM track_points/, 5],
    ['before its stats are saved', /UPDATE hikes SET distance_m/, 5],
  ])('changes nothing in a hike finished %s', async (_, at, count) => {
    const db = await freshDb();
    const { id } = await createHike(db, USER, 500);
    // A zigzag, so smoothing it once or twice gives different numbers.
    const zigzag = (i: number) =>
      fix(i * 10_000, { longitude: 121 + (i % 2) * 0.00005 });
    await saveLocations(db, [zigzag(1), zigzag(2), zigzag(3), zigzag(4)]);

    let finished: unknown;
    const late = await saveWhile(db, [zigzag(5)], at, async () => {
      await finishHike(db, id, 60_000);
      finished = [await getHike(db, id), await getTrackPoints(db, id)];
    });

    expect(late).toMatchObject({ saved: count - 4, stats: null, path: null });
    expect([await getHike(db, id), await getTrackPoints(db, id)]).toEqual(finished);
    expect(await getTrackPoints(db, id)).toHaveLength(count);
  });

  it('keeps the points when working out the stats fails', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER, 500);
    const failing = saveWhile(db, [fix(1000)], /UPDATE hikes SET distance_m/, async () => {
      throw new Error('disk full');
    });
    await expect(failing).rejects.toThrow('disk full');
    expect(await getTrackPoints(db, id)).toHaveLength(1);
  });

  it('does nothing for an empty batch', async () => {
    const db = await freshDb();
    await createHike(db, USER);
    expect(await saved(db, [])).toBe(0);
  });
});

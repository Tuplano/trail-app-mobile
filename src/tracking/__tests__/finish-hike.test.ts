import { createHike, getHike, setHikeStatus } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import { createTestDb } from '@/db/__tests__/test-db';
import { addTrackPoints, getTrackPath, getTrackPoints, type NewTrackPoint } from '@/db/track-points';
import type { Db, Tx } from '@/db/types';

import { finishHike } from '../finish-hike';
import { computeStats, computeTrack, refreshHikeStats } from '../hike-stats';
import * as smoothing from '../smooth-track';

/** The signed-in account in these tests: hikes and posts belong to an account. */
const USER = 'user-1';
const START = 1_700_000_000_000;

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));

/** Walking north with the GPS swinging ~5 m from side to side. */
const zigzag = (count: number): NewTrackPoint[] =>
  Array.from({ length: count }, (_, i) => ({
    recordedAt: START + i * 5000,
    lat: 10 + i * 0.00006,
    lng: 20 + (i % 2) * 0.00005,
    altitudeM: 100 + i / 10,
    accuracyM: 5,
    speedMps: 1.3,
    pressureHpa: 1000 - i / 100,
  }));

async function hikeWith(points: NewTrackPoint[]) {
  const db = createTestDb();
  await prepareDatabase(db);
  const { id } = await createHike(db, USER, START);
  await addTrackPoints(db, id, points);
  return { db, id };
}

const allPoints = (db: Db, id: string) => getTrackPoints(db, id, 0, 100_000);

afterEach(() => jest.restoreAllMocks());

describe('finishHike', () => {
  it.each(['recording', 'paused'] as const)(
    'saves the smoothed positions of a %s hike, with the numbers it was showing',
    async (status) => {
      const { db, id } = await hikeWith(zigzag(50));
      await setHikeStatus(db, id, status);
      const live = await refreshHikeStats(db, id);
      const raw = await allPoints(db, id);

      const finished = await finishHike(db, id, START + 300_000);

      const saved = await allPoints(db, id);
      expect(saved).toEqual(smoothing.smoothTrack(raw.map((p) => ({ ...p, accuracyM: 5 }))));
      expect(saved).not.toEqual(raw);
      expect(finished).toEqual({
        endedAt: START + 300_000,
        ...live,
        points: await getTrackPath(db, id),
      });
      expect(finished).toMatchObject(computeTrack(await getTrackPath(db, id)));
      expect(finished.stats.distanceM).toBeLessThan(computeStats(raw).distanceM * 0.95);
      expect(await getHike(db, id)).toMatchObject({
        status: 'finished',
        endedAt: START + 300_000,
        distanceM: finished.stats.distanceM,
        elevationGainM: finished.stats.elevationGainM,
        movingTimeS: finished.stats.movingTimeS,
      });
    },
  );

  it("uses the phone's headings, live and at the end alike", async () => {
    const plain = await hikeWith(zigzag(50));
    const { db, id } = await hikeWith(zigzag(50).map((p) => ({ ...p, headingDeg: 1 })));
    const live = await refreshHikeStats(db, id);

    const finished = await finishHike(db, id, START + 300_000);

    expect(finished).toMatchObject(live!);
    expect(finished.points).toEqual(await getTrackPath(db, id));
    expect(finished.points).not.toEqual((await finishHike(plain.db, plain.id)).points);
  });

  it('never smooths twice', async () => {
    const { db, id } = await hikeWith(zigzag(50));
    // Two at once, then once more.
    const [first, second] = await Promise.all([finishHike(db, id, 1), finishHike(db, id, 2)]);
    const hike = await getHike(db, id);
    const points = await allPoints(db, id);

    expect(second).toEqual(first);
    expect(await finishHike(db, id, 3)).toEqual(first);
    expect(await getHike(db, id)).toEqual(hike);
    expect(await allPoints(db, id)).toEqual(points);
  });

  it('handles a long hike: more points than fit in one statement', async () => {
    const { db, id } = await hikeWith(zigzag(1201));
    const { stats, path } = await finishHike(db, id);
    const saved = await getTrackPath(db, id);
    // The last ones were moved too, not only the first batch.
    expect(saved.at(-2)!.lng).not.toBe(zigzag(1201).at(-2)!.lng);
    expect({ stats, path }).toEqual(computeTrack(saved));
  });

  it('finishes a hike without any points', async () => {
    const { db, id } = await hikeWith([]);
    expect(await finishHike(db, id, 5)).toMatchObject({ endedAt: 5, path: [] });
    expect((await getHike(db, id))?.status).toBe('finished');
  });

  it('keeps everything as it was when the database fails halfway', async () => {
    const { db, id } = await hikeWith(zigzag(50));
    const before = [await getHike(db, id), await allPoints(db, id)];
    // The positions are written by then; the status is the last step.
    const failing: Db = {
      ...db,
      withTransactionAsync: (task) =>
        db.withTransactionAsync((tx) =>
          task({
            ...tx,
            runAsync: async (sql: string, ...params: never[]) => {
              if (sql.includes('SET status')) throw new Error('disk full');
              return tx.runAsync(sql, ...params);
            },
          } as Tx),
        ),
    };

    await expect(finishHike(failing, id)).rejects.toThrow('disk full');
    expect([await getHike(db, id), await allPoints(db, id)]).toEqual(before);

    await finishHike(db, id); // room again
    expect((await getHike(db, id))?.status).toBe('finished');
  });

  it('still finishes, with the raw points, when smoothing fails', async () => {
    const { db, id } = await hikeWith(zigzag(50));
    const raw = await allPoints(db, id);
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(smoothing, 'smoothTrack').mockImplementation(() => {
      throw new Error('bad math');
    });

    const { stats } = await finishHike(db, id);

    expect(await allPoints(db, id)).toEqual(raw);
    expect(stats).toEqual(computeStats(raw));
    expect(await getHike(db, id)).toMatchObject({ status: 'finished', distanceM: stats.distanceM });
  });

  it('rejects for a hike that is gone', async () => {
    const { db } = await hikeWith([]);
    await expect(finishHike(db, 'nope')).rejects.toThrow(/not found/);
  });
});

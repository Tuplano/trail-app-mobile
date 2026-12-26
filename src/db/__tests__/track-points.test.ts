import { createHike, getHike } from '../hikes';
import { prepareDatabase } from '../migrations';
import { createTestDb } from './test-db';
import {
  addTrackPoints,
  getLastTrackPoint,
  getRecordedPath,
  getTrackPath,
  getTrackPoints,
  type NewTrackPoint,
  setTrackPositions,
  toPath,
} from '../track-points';
import type { Db } from '../types';

/** The signed-in account in these tests: hikes and posts belong to an account. */
const USER = 'user-1';

// expo-crypto is native; Node's crypto gives the same random bytes in tests.
jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));

async function freshDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}

const fix = (i: number): NewTrackPoint => ({
  recordedAt: 1_700_000_000_000 + i * 1000,
  lat: 46.5 + i * 0.0001,
  lng: 7.9,
  altitudeM: 1200 + i,
  accuracyM: 5,
  speedMps: 1.2,
  pressureHpa: 880.5 - i * 0.01, // the barometer's air pressure, falling as the hiker climbs
});

describe('createHike', () => {
  it('saves a recording hike with a UUIDv7 id and empty stats', async () => {
    const db = await freshDb();
    const hike = await createHike(db, USER, 1_700_000_000_000);

    expect(hike).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{14}7/),
      userId: USER, // the account that started it
      title: null,
      status: 'recording',
      startedAt: 1_700_000_000_000,
      endedAt: null,
      syncStatus: 'pending',
      clientUpdatedAt: 1_700_000_000_000,
      visibility: 'private', // until the hiker shares it
      distanceM: 0,
      elevationGainM: 0,
      movingTimeS: 0,
      source: 'recorded', // recorded here, not imported from a GPX file
      importFileUri: null,
      statsSource: 'phone', // the phone's estimate until the server's numbers arrive
      serverPostId: null, // not shared from elsewhere
    });
    expect(await getHike(db, hike.id)).toEqual(hike);
  });

  it('returns null for an unknown id', async () => {
    const db = await freshDb();
    expect(await getHike(db, 'nope')).toBeNull();
  });
});

describe('setTrackPositions', () => {
  it('moves only the given points of this hike, over more than one batch', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER);
    const other = await createHike(db, USER);
    const fixes = Array.from({ length: 1201 }, (_, i) => fix(i));
    await addTrackPoints(db, id, fixes);
    await addTrackPoints(db, other.id, [fix(0), fix(1)]);

    // All but the first one.
    const moved = fixes.map((_, seq) => ({ seq, lat: -seq / 100, lng: seq / 10 })).slice(1);
    await db.withTransactionAsync((tx) => setTrackPositions(tx, id, moved));

    const points = await getTrackPoints(db, id, 0, 2000);
    expect(points).toEqual(
      fixes.map((f, seq) => ({ ...f, seq, ...(seq > 0 && { lat: -seq / 100, lng: seq / 10 }) })),
    );
    expect(await getTrackPoints(db, other.id)).toEqual([fix(0), fix(1)].map((f, seq) => ({ ...f, seq })));
  });

  it('does nothing for no positions', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER);
    await db.withTransactionAsync((tx) => setTrackPositions(tx, id, []));
    expect(await getTrackPoints(db, id)).toEqual([]);
  });
});

describe('addTrackPoints', () => {
  it('numbers points from 0 and continues where the last batch ended', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER);

    await addTrackPoints(db, id, [fix(0), fix(1)]);
    await addTrackPoints(db, id, [fix(2)]);

    const points = await getTrackPoints(db, id);
    expect(points.map((p) => p.seq)).toEqual([0, 1, 2]);
    expect(points.map((p) => p.recordedAt)).toEqual([fix(0), fix(1), fix(2)].map((p) => p.recordedAt));
  });

  it('returns points in the API upload shape, with missing readings as null', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER);
    await addTrackPoints(db, id, [{ recordedAt: 5, lat: 1, lng: 2 }]);

    expect(await getTrackPoints(db, id)).toEqual([
      {
        seq: 0,
        recordedAt: 5,
        lat: 1,
        lng: 2,
        altitudeM: null,
        accuracyM: null,
        speedMps: null,
        pressureHpa: null, // a phone without a barometer
      },
    ]);
  });

  it('keeps each hike’s numbering separate', async () => {
    const db = await freshDb();
    const a = await createHike(db, USER, 1);
    const b = await createHike(db, USER, 2);
    await addTrackPoints(db, a.id, [fix(0), fix(1)]);
    await addTrackPoints(db, b.id, [fix(0)]);

    expect((await getTrackPoints(db, b.id)).map((p) => p.seq)).toEqual([0]);
  });

  it('saves nothing from a batch with a bad point', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER);
    await expect(addTrackPoints(db, id, [fix(0), { ...fix(1), lat: 200 }])).rejects.toThrow(
      /CHECK/,
    );
    expect(await getTrackPoints(db, id)).toEqual([]);
  });

  it('handles more points than fit in one INSERT', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER);
    await addTrackPoints(db, id, Array.from({ length: 1201 }, (_, i) => fix(i)));

    const page = await getTrackPoints(db, id, 1000, 500);
    expect(page.map((p) => p.seq)).toEqual(Array.from({ length: 201 }, (_, i) => 1000 + i));
  });
});

describe('the heading', () => {
  it('is only read for smoothing, and never in what gets uploaded', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER);
    await addTrackPoints(db, id, [{ ...fix(0), headingDeg: 87.5 }, fix(1)]);

    const recorded = await getRecordedPath(db, id);
    expect(recorded.map((p) => [p.speedMps, p.headingDeg])).toEqual([[1.2, 87.5], [1.2, null]]);

    const path = await getTrackPath(db, id);
    expect(toPath(recorded)).toEqual(path);
    for (const points of [path, await getTrackPoints(db, id), [await getLastTrackPoint(db, id)]]) {
      for (const point of points) expect(point).not.toHaveProperty('headingDeg');
    }
  });
});

describe('getLastTrackPoint', () => {
  it('is the newest point, or null for a hike without points', async () => {
    const db = await freshDb();
    const { id } = await createHike(db, USER);
    expect(await getLastTrackPoint(db, id)).toBeNull();

    await addTrackPoints(db, id, [fix(0), fix(1), fix(2)]);
    expect(await getLastTrackPoint(db, id)).toEqual({ ...fix(2), seq: 2 });
  });
});

import type { LocationObject } from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { createHike, getHike, listFinishedHikes, setHikeStatus } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import { createTestDb } from '@/db/__tests__/test-db';
import { getDueItems } from '@/db/outbox';
import { addTrackPoints, getTrackPoints } from '@/db/track-points';
import type { Db } from '@/db/types';
import { useAuthStore } from '@/features/auth/auth-store';
import { watchSessionEnd } from '@/features/auth/session-end';
import { queueFinishedHikes } from '@/sync/queue-hikes';

import { EMPTY_STATS } from '../hike-stats';
import { useLiveTrackStore } from '../live-track-store';
import { useRecorderStore } from '../recorder-store';

/*
 * Two people share a phone. A's session ends, on purpose or by itself, with a
 * hike on Record, and B may sign in. B must never see or change A's hike, and
 * A must find all of it when back.
 *
 * The recorder, the GPS task, the auth store and SQLite are real. Only the
 * phone's own parts (GPS, barometer, keystore) are stand-ins.
 */

let mockDb: Db;
/** While set, opening the database waits for it: a moment to end the session in. */
let mockDbHold: Promise<void> | null = null;
jest.mock('@/db/database', () => ({
  getDb: async () => {
    await mockDbHold;
    return mockDb;
  },
}));

const mockGps = { on: false, hold: null as Promise<void> | null };
jest.mock('expo-location', () => ({
  Accuracy: { Highest: 5 },
  ActivityType: { Fitness: 3 },
  startLocationUpdatesAsync: async () => {
    await mockGps.hold;
    mockGps.on = true;
  },
  stopLocationUpdatesAsync: async () => {
    mockGps.on = false;
  },
  hasStartedLocationUpdatesAsync: async () => mockGps.on,
}));

jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-sensors', () => ({ Barometer: { isAvailableAsync: async () => false } }));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) =>
    new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}));
jest.mock('../location-permission', () => ({ requireLocationAccess: async () => {} }));
jest.mock('@/sync/sync', () => ({ requestSync: async () => {} }));

const recorder = () => useRecorderStore.getState();
const live = () => useLiveTrackStore.getState();

const signIn = (id: string) =>
  useAuthStore.getState().signIn({ accessToken: id, refreshToken: id, user: { id } } as never);
/** What the app does when the signed-in part of it opens. */
const openAppAs = async (id: string) => {
  await signIn(id);
  await recorder().restore();
  await queueFinishedHikes();
};
/** Ends the session the way a rejected token refresh does. */
const sessionEnds = () => useAuthStore.getState().clearIf(() => true);

/** The background task, as the app registered it with the phone. */
const gpsTask = jest.mocked(TaskManager.defineTask).mock.calls[0][1];

let clock: number;
/** The phone hands the GPS task one new fix, a little further along. */
async function walk(): Promise<void> {
  clock += 10_000;
  const coords = { latitude: 14.6 + (clock % 1e7) / 1e9, longitude: 121, altitude: 100, accuracy: 4 };
  const fix = { timestamp: clock, coords } as LocationObject;
  await gpsTask({ data: { locations: [fix] }, error: null } as never);
}

const pointCount = async (hikeId: string) => (await getTrackPoints(mockDb, hikeId)).length;
const statusOf = async (hikeId: string) => (await getHike(mockDb, hikeId))?.status;

function hold() {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  return { held, release };
}

/** Nothing of anyone's on Record. */
function expectEmptyRecorder() {
  expect(recorder()).toMatchObject({
    status: 'idle',
    hikeId: null,
    startedAt: null,
    endedAt: null,
    saving: false,
    restored: false,
  });
  expect(live()).toMatchObject({ stats: EMPTY_STATS, path: [] });
}

let stopWatching: () => void;

beforeEach(async () => {
  mockDbHold = null;
  mockGps.on = false;
  mockGps.hold = null;
  clock = Date.now();
  mockDb = createTestDb();
  await prepareDatabase(mockDb);
  useAuthStore.setState({ status: 'signedOut', user: null, session: null });
  recorder().reset();
  live().reset();
  stopWatching = watchSessionEnd();
});

afterEach(() => stopWatching());

describe('a finished hike that was never saved or discarded', () => {
  it("is gone from Record for the next account, and in its owner's History when they are back", async () => {
    await openAppAs('A');
    await recorder().start();
    const hikeId = recorder().hikeId!;
    await walk();
    await walk();
    await recorder().finish();

    await sessionEnds();
    expectEmptyRecorder();
    await openAppAs('B');

    expectEmptyRecorder();
    await expect(recorder().discard()).rejects.toThrow(/idle to idle/);
    await expect(recorder().save('Mine now')).rejects.toThrow(/idle to idle/);
    expect(await listFinishedHikes(mockDb, 'B')).toEqual([]);
    expect(await getHike(mockDb, hikeId)).toMatchObject({ userId: 'A', title: null });
    expect(await pointCount(hikeId)).toBe(2);

    await sessionEnds();
    await openAppAs('A');
    expect(await listFinishedHikes(mockDb, 'A')).toMatchObject([{ id: hikeId, pointCount: 2 }]);
    expect((await getDueItems(mockDb, 'A')).map((item) => item.entityId)).toEqual([hikeId]);
  });
});

describe('a session that ends by itself while recording', () => {
  /** A is recording, with one point saved, when their login ends. */
  async function endedMidHike(): Promise<string> {
    await openAppAs('A');
    await recorder().start();
    const hikeId = recorder().hikeId!;
    await walk();
    expect(live().path).toHaveLength(1);
    await sessionEnds();
    return hikeId;
  }

  it('goes on saving points, unseen, and is picked up when the same person is back', async () => {
    const hikeId = await endedMidHike();

    await walk();
    await walk();
    expectEmptyRecorder();
    expect(mockGps.on).toBe(true);
    expect(await pointCount(hikeId)).toBe(3);

    await openAppAs('A');
    expect(recorder()).toMatchObject({ status: 'recording', hikeId, restored: true });
    expect(live().stats.pointCount).toBe(3);
    expect(mockGps.on).toBe(true);
    await walk();
    expect(live().stats.pointCount).toBe(4);
  });

  it('is paused when someone else signs in, whose own hike then gets the points', async () => {
    const hikeA = await endedMidHike();
    await walk();

    await openAppAs('B');
    expectEmptyRecorder();
    expect(await statusOf(hikeA)).toBe('paused');
    expect(mockGps.on).toBe(false);
    await walk(); // a late fix, with no hike recording
    expectEmptyRecorder();

    await recorder().start();
    const hikeB = recorder().hikeId!;
    clock = Date.now();
    await walk();
    await walk();
    expect(await pointCount(hikeA)).toBe(2);
    expect(await pointCount(hikeB)).toBe(2);
    expect(live().stats.pointCount).toBe(2);
    await recorder().finish();
    await recorder().discard();

    await sessionEnds();
    await openAppAs('A');
    expect(recorder()).toMatchObject({ status: 'paused', hikeId: hikeA });
    expect(live().stats.pointCount).toBe(2);
  });

  it("keeps GPS on for the next account's own unfinished hike", async () => {
    const hikeA = await endedMidHike();
    // Two at once can only be left over from before others' hikes were paused.
    const hikeB = await createHike(mockDb, 'B', Date.now() - 60_000);

    await openAppAs('B');

    expect(recorder()).toMatchObject({ status: 'recording', hikeId: hikeB.id });
    expect(mockGps.on).toBe(true);
    await walk();
    expect(await pointCount(hikeA)).toBe(1);
    expect(await pointCount(hikeB.id)).toBe(1);
  });

  it("doesn't show the next account a point that was still being saved", async () => {
    const hikeA = await endedMidHike();
    // Holds the save between reading which hike records and adding the point.
    const { held, release } = hold();
    const real = mockDb;
    let reached!: () => void;
    const reading = new Promise<void>((resolve) => (reached = resolve));
    mockDb = {
      ...real,
      getFirstAsync: async (sql: string, ...params: never[]) => {
        const row = await real.getFirstAsync(sql, ...params);
        if (sql.includes("status = 'recording'")) {
          reached();
          await held;
        }
        return row;
      },
    } as Db;
    const saving = walk();
    await reading;
    mockDb = real;

    await openAppAs('B');
    release();
    await saving;

    expectEmptyRecorder();
    expect(await pointCount(hikeA)).toBe(2); // still A's own point
  });

  it("refuses to start the next account's hike while the old one can't be paused", async () => {
    const hikeA = await endedMidHike();
    const real = mockDb;
    mockDb = {
      ...real,
      runAsync: async (sql: string, ...params: never[]) => {
        if (sql.includes("SET status = 'paused'")) throw new Error('disk full');
        return real.runAsync(sql, ...params);
      },
    } as Db;
    await signIn('B');

    await expect(recorder().restore()).rejects.toThrow('disk full');
    await expect(recorder().start()).rejects.toThrow('disk full');
    expectEmptyRecorder();
    expect(await real.getAllAsync('SELECT id FROM hikes')).toEqual([{ id: hikeA }]);

    mockDb = real; // room again
    await recorder().start();
    expect(recorder().status).toBe('recording');
    expect(await statusOf(hikeA)).toBe('paused');
  });
});

it('saves points when the app was woken before it knows who is signed in', async () => {
  const { id } = await createHike(mockDb, 'A', clock);
  useAuthStore.setState({ status: 'loading', user: null, session: null });
  await walk();
  expect(await pointCount(id)).toBe(1);
  expectEmptyRecorder();

  await openAppAs('A');
  expect(live().stats.pointCount).toBe(1);
});

describe('a session that ends while the recorder is still busy', () => {
  type Case = {
    action: string;
    /** Where the hike is when the action is tapped; null: there is none yet. */
    from: 'recording' | 'paused' | 'finished' | null;
    run: () => Promise<unknown>;
    /** Where the hike ends up with nobody signed in, and once B records. */
    alone: string | undefined;
    withB: string | undefined;
  };
  const cases: Case[] = [
    { action: 'start', from: null, run: () => recorder().start(), alone: 'recording', withB: 'paused' },
    { action: 'pause', from: 'recording', run: () => recorder().pause(), alone: 'paused', withB: 'paused' },
    { action: 'resume', from: 'paused', run: () => recorder().resume(), alone: 'recording', withB: 'paused' },
    { action: 'finish', from: 'recording', run: () => recorder().finish(), alone: 'finished', withB: 'finished' },
    { action: 'save', from: 'finished', run: () => recorder().save('Ridge'), alone: 'finished', withB: 'finished' },
    { action: 'discard', from: 'finished', run: () => recorder().discard(), alone: undefined, withB: undefined },
  ];

  /** A taps the action, and the session ends before the database answers. */
  async function endDuring({ from, run }: Case) {
    await openAppAs('A');
    if (from) {
      await recorder().start();
      await walk();
      if (from === 'paused') await recorder().pause();
      if (from === 'finished') await recorder().finish();
    }
    const { held, release } = hold();
    mockDbHold = held;
    const action = run();
    await sessionEnds();
    expectEmptyRecorder();
    return { action, release };
  }
  const hikeOf = (userId: string) =>
    mockDb.getFirstAsync<{ status: string; title: string | null }>(
      'SELECT status, title FROM hikes WHERE user_id = ?',
      [userId],
    );

  it.each(cases)('$action finishes on its hike but shows nothing', async (testCase) => {
    const { action, release } = await endDuring(testCase);
    release();
    await action;

    expectEmptyRecorder();
    const hike = await hikeOf('A');
    expect(hike?.status).toBe(testCase.alone);
    expect(mockGps.on).toBe(testCase.alone === 'recording');
    if (testCase.action === 'save') expect(hike?.title).toBe('Ridge');
  });

  it.each(cases)("$action leaves the next account's Start alone", async (testCase) => {
    const { action, release } = await endDuring(testCase);
    await signIn('B');
    const starting = recorder().start();
    expect(recorder().saving).toBe(true);

    release();
    await action;
    expect(recorder()).toMatchObject({ status: 'idle', hikeId: null, saving: true });
    await expect(recorder().start()).rejects.toThrow(/still saving/);
    await starting;

    expect(recorder()).toMatchObject({ status: 'recording', saving: false });
    expect((await getHike(mockDb, recorder().hikeId!))?.userId).toBe('B');
    expect((await hikeOf('A'))?.status).toBe(testCase.withB);
    expect(mockGps.on).toBe(true);
    expect(live().path).toEqual([]);
  });

  it('restore shows nothing, and the hike it found is paused for the next account', async () => {
    const hike = await createHike(mockDb, 'A', Date.now() - 60_000);
    await addTrackPoints(mockDb, hike.id, [{ recordedAt: Date.now(), lat: 14.6, lng: 121 }]);
    await signIn('A');
    const { held, release } = hold();
    mockDbHold = held;
    const restoringA = recorder().restore();
    await sessionEnds();
    await signIn('B');
    const restoringB = recorder().restore();

    release();
    await restoringA;
    expect(recorder()).toMatchObject({ status: 'idle', hikeId: null, saving: true });
    await restoringB;

    expectEmptyRecorder();
    expect(await statusOf(hike.id)).toBe('paused');
    expect(mockGps.on).toBe(false);
  });

  it('a Start still waiting for GPS leaves no GPS running for the next account', async () => {
    await openAppAs('A');
    const { held, release } = hold();
    mockGps.hold = held;
    const startingA = recorder().start();
    while (!(await hikeOf('A'))) await new Promise((resolve) => setImmediate(resolve));
    await sessionEnds();
    await signIn('B');
    const restoringB = recorder().restore();
    release();
    await Promise.all([startingA, restoringB]);

    expectEmptyRecorder();
    expect((await hikeOf('A'))?.status).toBe('paused');
    expect(mockGps.on).toBe(false);
  });

  it("a Start that fails doesn't free the next account's buttons", async () => {
    await openAppAs('A');
    let fail!: (error: Error) => void;
    mockGps.hold = new Promise<void>((_, reject) => (fail = reject));
    const startingA = recorder().start();
    while (!(await hikeOf('A'))) await new Promise((resolve) => setImmediate(resolve));
    await sessionEnds();
    await signIn('B');
    const startingB = recorder().start();
    fail(new Error('location services off'));

    await expect(startingA).rejects.toThrow('location services off');
    expect(recorder().saving).toBe(true);
    mockGps.hold = null;
    await startingB;
    expect(recorder().status).toBe('recording');
    expect(await hikeOf('A')).toBeNull(); // it never recorded anything
  });
});

it('leaves a paused hike of someone else as it was', async () => {
  const { id } = await createHike(mockDb, 'A', 1000);
  await setHikeStatus(mockDb, id, 'paused', 2000);
  await openAppAs('B');
  expect(await getHike(mockDb, id)).toMatchObject({ status: 'paused', clientUpdatedAt: 2000 });
});

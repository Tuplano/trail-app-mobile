import { createHike, getHike, setHikeStatus } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import { createTestDb } from '@/db/__tests__/test-db';
import { enqueueUnsyncedHikes, getDueItems } from '@/db/outbox';
import { addTrackPoints, getTrackPath } from '@/db/track-points';
import type { Db } from '@/db/types';
import { useAuthStore } from '@/features/auth/auth-store';
import { requestSync } from '@/sync/sync';

import { computeTrack, EMPTY_STATS } from '../hike-stats';
import { useLiveTrackStore } from '../live-track-store';
import { LocationPermissionError, requireLocationAccess } from '../location-permission';
import { ensureLocationUpdates, startLocationUpdates, stopLocationUpdates } from '../location-task';
import { canTransition, useRecorderStore } from '../recorder-store';
import { NO_RIDE } from '../ride-watch';
import { recordTrip, tricycle, walk } from './simulated-track';

/** The signed-in account in these tests: hikes and posts belong to an account. */
const USER = 'user-1';

// The recorder saves to a real in-memory SQLite database (see db/__tests__/test-db.ts).
let mockDb: Promise<Db>;
jest.mock('@/db/database', () => ({ getDb: () => mockDb }));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));
// GPS is native, so it's replaced with mocks we can check and make fail.
jest.mock('../location-permission', () => ({
  LocationPermissionError: class LocationPermissionError extends Error {},
  requireLocationAccess: jest.fn(),
}));
jest.mock('../location-task', () => ({
  ensureLocationUpdates: jest.fn(),
  startLocationUpdates: jest.fn(),
  stopLocationUpdates: jest.fn(),
}));
// Uploading is tested in sync's own tests; here we only check Finish asks for it.
jest.mock('@/sync/sync', () => ({ requestSync: jest.fn(() => Promise.resolve()) }));

const askPermission = jest.mocked(requireLocationAccess);
const ensureGps = jest.mocked(ensureLocationUpdates);
const startGps = jest.mocked(startLocationUpdates);
const stopGps = jest.mocked(stopLocationUpdates);

const initialState = useRecorderStore.getState();
const recorder = () => useRecorderStore.getState();

beforeEach(() => {
  jest.resetAllMocks();
  useRecorderStore.setState(initialState, true);
  // Hikes belong to the signed-in account.
  useAuthStore.setState({ status: 'signedIn', user: { id: USER } as never, session: null });
  mockDb = (async () => {
    const db = createTestDb();
    await prepareDatabase(db);
    return db;
  })();
});

const hikeCount = async () =>
  (await (await mockDb).getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM hikes'))?.n;

describe('recorder store', () => {
  it('saves every step of a hike to the database', async () => {
    const db = await mockDb;

    await recorder().start();
    const { hikeId } = recorder();
    expect(recorder()).toMatchObject({ status: 'recording', saving: false });
    expect(await getHike(db, hikeId!)).toMatchObject({ status: 'recording', endedAt: null });

    await recorder().pause();
    expect(recorder().status).toBe('paused');
    expect((await getHike(db, hikeId!))?.status).toBe('paused');

    await recorder().resume();
    expect((await getHike(db, hikeId!))?.status).toBe('recording');

    await recorder().finish();
    expect(recorder().status).toBe('finished');
    const finished = await getHike(db, hikeId!);
    expect(finished).toMatchObject({ status: 'finished', syncStatus: 'pending' });
    expect(finished?.endedAt).toEqual(expect.any(Number));

    await recorder().save('  Mt. Pulag  ');
    expect(recorder()).toMatchObject({ status: 'idle', hikeId: null });
    // The hike stays saved, under the trimmed name.
    expect(await getHike(db, hikeId!)).toMatchObject({ status: 'finished', title: 'Mt. Pulag' });
  });

  it('runs GPS only while recording', async () => {
    await recorder().start();
    expect(startGps).toHaveBeenCalledTimes(1);

    await recorder().pause();
    expect(stopGps).toHaveBeenCalledTimes(1);

    await recorder().resume();
    expect(startGps).toHaveBeenCalledTimes(2);

    await recorder().finish();
    expect(stopGps).toHaveBeenCalledTimes(2);
  });

  it('starts each hike with empty stats and an empty track', async () => {
    useLiveTrackStore.setState({
      stats: { ...EMPTY_STATS, pointCount: 1, distanceM: 900 },
      path: [{ recordedAt: 1, lat: 1, lng: 1, altitudeM: null }],
    });
    await recorder().start();
    expect(useLiveTrackStore.getState()).toMatchObject({ stats: EMPTY_STATS, path: [] });
  });

  it('remembers when the hike started and ended, for the clock', async () => {
    const db = await mockDb;
    await recorder().start();
    const hike = await getHike(db, recorder().hikeId!);
    expect(recorder()).toMatchObject({ startedAt: hike!.startedAt, endedAt: null });

    await recorder().finish();
    const { endedAt } = recorder();
    expect(endedAt).toBe((await getHike(db, hike!.id))!.endedAt);

    await recorder().save('');
    expect(recorder()).toMatchObject({ startedAt: null, endedAt: null });
  });

  it('saves nothing without full location access', async () => {
    askPermission.mockRejectedValue(new LocationPermissionError('ask-background'));
    await expect(recorder().start()).rejects.toBeInstanceOf(LocationPermissionError);
    expect(recorder()).toMatchObject({ status: 'idle', hikeId: null, saving: false });
    expect(startGps).not.toHaveBeenCalled();
    expect(await hikeCount()).toBe(0);
  });

  it('removes the new hike when GPS fails to start', async () => {
    startGps.mockRejectedValue(new Error('location services off'));
    await expect(recorder().start()).rejects.toThrow('location services off');
    expect(recorder().status).toBe('idle');
    expect(await hikeCount()).toBe(0);
  });

  it('still pauses when GPS fails to stop', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await recorder().start();
    stopGps.mockRejectedValue(new Error('stuck'));
    await recorder().pause();
    expect(recorder().status).toBe('paused');
    expect((await getHike(await mockDb, recorder().hikeId!))?.status).toBe('paused');
  });

  it('stays paused when resuming without permission', async () => {
    await recorder().start();
    await recorder().pause();
    askPermission.mockRejectedValue(new LocationPermissionError('foreground-blocked'));
    await expect(recorder().resume()).rejects.toBeInstanceOf(LocationPermissionError);
    expect(recorder().status).toBe('paused');
    expect((await getHike(await mockDb, recorder().hikeId!))?.status).toBe('paused');
  });

  it('rejects invalid transitions without touching the database', async () => {
    await expect(recorder().pause()).rejects.toThrow(/idle to paused/);
    await expect(recorder().finish()).rejects.toThrow(/idle to finished/);
    await expect(recorder().save('x')).rejects.toThrow(/idle to idle/);
    await expect(recorder().discard()).rejects.toThrow(/idle to idle/);
    expect(await hikeCount()).toBe(0);
    expect(canTransition('finished', 'recording')).toBe(false);
  });

  it('creates one hike when Start is tapped twice quickly', async () => {
    const first = recorder().start();
    await expect(recorder().start()).rejects.toThrow(/still saving/);
    await first;
    expect(recorder().status).toBe('recording');
    expect(await hikeCount()).toBe(1);
  });

  it('shows the track exactly as it was saved on Finish', async () => {
    const db = await mockDb;
    await recorder().start();
    const hikeId = recorder().hikeId!;
    await addTrackPoints(
      db,
      hikeId,
      Array.from({ length: 20 }, (_, i) => ({
        recordedAt: i * 10_000,
        lat: 14.6 + i * 0.0001,
        lng: 121 + (i % 2) * 0.00005,
      })),
    );

    await recorder().finish();

    const { stats, path } = useLiveTrackStore.getState();
    expect({ stats, path }).toEqual(computeTrack(await getTrackPath(db, hikeId)));
    expect(await getHike(db, hikeId)).toMatchObject({
      distanceM: stats.distanceM,
      movingTimeS: stats.movingTimeS,
    });
  });

  it('stays recording when finishing fails', async () => {
    const db = await mockDb;
    await recorder().start();
    const hikeId = recorder().hikeId!;
    mockDb = Promise.resolve({
      ...db,
      withTransactionAsync: () => Promise.reject(new Error('disk full')),
    });
    await expect(recorder().finish()).rejects.toThrow('disk full');
    expect(recorder()).toMatchObject({ status: 'recording', hikeId, saving: false });
    expect((await getHike(db, hikeId))?.status).toBe('recording');
  });

  it('stays where it was when saving fails', async () => {
    mockDb = Promise.reject(new Error('disk full'));
    await expect(recorder().start()).rejects.toThrow('disk full');
    expect(recorder()).toMatchObject({ status: 'idle', hikeId: null, saving: false });
  });
});

describe('restoring after the app restarts', () => {
  /** A hike left in the database by an app that was killed mid-hike. */
  async function leftBehind(status: 'recording' | 'paused') {
    const db = await mockDb;
    const hike = await createHike(db, USER, 1_000_000);
    await addTrackPoints(db, hike.id, [
      { recordedAt: 1_000_000, lat: 14.6, lng: 121.0, altitudeM: 100 },
      { recordedAt: 1_010_000, lat: 14.6001, lng: 121.0, altitudeM: 100 },
    ]);
    if (status === 'paused') await setHikeStatus(db, hike.id, 'paused');
    return hike;
  }

  it('picks a recording hike back up: screen, stats, map and GPS', async () => {
    const hike = await leftBehind('recording');

    await recorder().restore();

    expect(recorder()).toMatchObject({
      status: 'recording',
      hikeId: hike.id,
      startedAt: 1_000_000,
      endedAt: null,
      restored: true,
      saving: false,
    });
    expect(ensureGps).toHaveBeenCalled();
    expect(useLiveTrackStore.getState().stats.pointCount).toBe(2);
    expect(useLiveTrackStore.getState().path).toHaveLength(2);
  });

  it('restores a paused hike as paused, with GPS off', async () => {
    await leftBehind('paused');
    await recorder().restore();
    expect(recorder()).toMatchObject({ status: 'paused', restored: true });
    expect(stopGps).toHaveBeenCalled();
    expect(ensureGps).not.toHaveBeenCalled();
  });

  it('pauses the hike if GPS can no longer run', async () => {
    const hike = await leftBehind('recording');
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    askPermission.mockRejectedValue(new LocationPermissionError('foreground-blocked'));

    await recorder().restore();

    expect(recorder().status).toBe('paused');
    expect((await getHike(await mockDb, hike.id))?.status).toBe('paused');
  });

  it('stays idle with no unfinished hike, and stops stray GPS', async () => {
    await recorder().restore();
    expect(recorder()).toMatchObject({ status: 'idle', hikeId: null, restored: false });
    expect(stopGps).toHaveBeenCalled();
  });

  it('leaves a hike already on screen alone', async () => {
    await recorder().start();
    const { hikeId } = recorder();
    await recorder().restore();
    expect(recorder()).toMatchObject({ hikeId, restored: false });
  });

  it('clears the restored note on the next change', async () => {
    await leftBehind('recording');
    await recorder().restore();
    await recorder().pause();
    expect(recorder().restored).toBe(false);
  });
});

describe('finishing: save or discard', () => {
  async function finishedHike() {
    const db = await mockDb;
    await recorder().start();
    const { hikeId } = recorder();
    await addTrackPoints(db, hikeId!, [{ recordedAt: Date.now(), lat: 14.6, lng: 121.0 }]);
    await recorder().finish();
    return { db, hikeId: hikeId! };
  }

  it('waits for Save before queuing the upload', async () => {
    const { db, hikeId } = await finishedHike();
    expect(await getDueItems(db, USER)).toEqual([]); // finished, but not queued yet
    expect(requestSync).not.toHaveBeenCalled();

    await recorder().save('Ridge loop');
    expect((await getDueItems(db, USER)).map((i) => i.entityId)).toEqual([hikeId]);
    expect(requestSync).toHaveBeenCalled(); // and asks to upload it right away
  });

  it('keeps no name when the name is left blank', async () => {
    const { db, hikeId } = await finishedHike();
    await recorder().save('   ');
    expect((await getHike(db, hikeId))?.title).toBeNull();
  });

  it('deletes the hike on Discard, and queues only its deletion', async () => {
    const { db, hikeId } = await finishedHike();
    await recorder().discard();
    expect(recorder()).toMatchObject({ status: 'idle', hikeId: null });
    expect(await getHike(db, hikeId)).toBeNull();
    expect(await getDueItems(db, USER)).toMatchObject([{ kind: 'hike_delete', entityId: hikeId }]);
    expect(useLiveTrackStore.getState()).toMatchObject({ stats: EMPTY_STATS, path: [] });
  });
});

describe('a ride in the finished hike', () => {
  async function finishedWith(points = recordTrip([...tricycle(720), ...walk(1200)], 1)) {
    const db = await mockDb;
    await recorder().start();
    const hikeId = recorder().hikeId!;
    await addTrackPoints(db, hikeId, points);
    await recorder().finish();
    return { db, hikeId };
  }
  const trimmed = () => {
    const { ride } = recorder();
    if (ride?.kind !== 'trim') throw new Error('Expected a ride to leave out');
    return ride.trimmed;
  };

  it('is offered, with nothing chosen yet', async () => {
    await finishedWith();
    expect(recorder().rideChoice).toBeNull();
    expect(trimmed()).toMatchObject({ from: expect.any(Number), endM: 0 });
    expect(trimmed().stats.distanceM).toBeLessThan(
      useLiveTrackStore.getState().stats.distanceM / 2,
    );
  });

  it('is saved as it was previewed when left out', async () => {
    const { db, hikeId } = await finishedWith();
    recorder().chooseRide('keep');
    recorder().chooseRide('leave-out');
    const { stats, path, startedAt, endedAt } = trimmed();

    expect(await recorder().save('Ridge')).toBe('saved');

    expect(await getHike(db, hikeId)).toMatchObject({
      title: 'Ridge',
      startedAt,
      endedAt,
      distanceM: stats.distanceM,
    });
    expect(computeTrack(await getTrackPath(db, hikeId))).toEqual({ stats, path });
    expect((await getDueItems(db, USER)).map((i) => i.entityId)).toEqual([hikeId]);
    expect(recorder()).toMatchObject({ status: 'idle', ride: null, rideChoice: null });
  });

  it.each([null, 'keep'] as const)('stays in when the choice is %s', async (choice) => {
    const { db, hikeId } = await finishedWith();
    const before = await getTrackPath(db, hikeId);
    if (choice) recorder().chooseRide(choice);
    expect(await recorder().save('Ridge')).toBe('saved');
    expect(await getTrackPath(db, hikeId)).toEqual(before);
  });

  it('stays in, and says so, when the hike may already be uploading', async () => {
    const { db, hikeId } = await finishedWith();
    const before = await getTrackPath(db, hikeId);
    await enqueueUnsyncedHikes(db, USER); // Retry, tapped before Save
    recorder().chooseRide('leave-out');
    expect(await recorder().save('Ridge')).toBe('ride-kept');
    expect(await getTrackPath(db, hikeId)).toEqual(before);
    expect(recorder().status).toBe('idle');
  });

  it('keeps the choice when saving fails, so Save can be tapped again', async () => {
    const { db, hikeId } = await finishedWith();
    recorder().chooseRide('leave-out');
    mockDb = Promise.resolve({
      ...db,
      withTransactionAsync: () => Promise.reject(new Error('disk full')),
    });
    await expect(recorder().save('Ridge')).rejects.toThrow('disk full');
    expect(recorder()).toMatchObject({ status: 'finished', hikeId, rideChoice: 'leave-out' });
  });

  it("isn't there for a plain walk, and is forgotten when the session ends", async () => {
    await finishedWith(recordTrip(walk(600), 1));
    expect(recorder().ride).toBeNull();
    recorder().chooseRide('leave-out');
    expect(recorder().rideChoice).toBeNull();
    await recorder().discard();

    await finishedWith();
    recorder().chooseRide('leave-out');
    recorder().reset();
    expect(recorder()).toMatchObject({ ride: null, rideChoice: null });
  });
});

describe('the ride warning', () => {
  const live = () => useLiveTrackStore.getState();
  const warn = () => live().setRide({ ...live().ride, showing: true, lastRideAt: 1 });

  it('goes away on Pause, and is remembered as the same ride', async () => {
    await recorder().start();
    warn();
    await recorder().pause();
    expect(live().ride).toEqual({ showing: false, lastRideAt: 1, dismissed: false });
  });

  it('starts over after Finish, and with a new hike', async () => {
    await recorder().start();
    warn();
    live().dismissRide();
    await recorder().finish();
    expect(live().ride).toEqual(NO_RIDE);
    await recorder().discard();
    live().dismissRide();
    await recorder().start();
    expect(live().ride).toEqual(NO_RIDE);
  });
});

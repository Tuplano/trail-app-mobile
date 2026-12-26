import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';

import { createHike, setHikeStatus } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import { createTestDb } from '@/db/__tests__/test-db';
import { addTrackPoints } from '@/db/track-points';
import type { Db } from '@/db/types';
import { useAuthStore } from '@/features/auth/auth-store';

import { useLiveTrackStore } from '../live-track-store';
import { watchForRide } from '../watch-for-ride';
import { fixAt } from './simulated-track';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) =>
    new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  getPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  dismissNotificationAsync: jest.fn(),
}));

const permissions = jest.mocked(Notifications.getPermissionsAsync);
const notify = jest.mocked(Notifications.scheduleNotificationAsync);
const dismiss = jest.mocked(Notifications.dismissNotificationAsync);
const live = () => useLiveTrackStore.getState();
const signedInAs = (id: string) =>
  useAuthStore.setState({ status: 'signedIn', user: { id } as never, session: null });
const appIs = (state: string) => {
  (AppState as { currentState: string }).currentState = state;
};

let db: Db;
let hikeId: string;
let seconds: number;
let east: number;

/** Moves on at this speed, checking after each fix as the location task does. */
async function go(kmh: number, forS: number, step = 10) {
  for (const end = seconds + forS; seconds < end; ) {
    seconds += step;
    east += (kmh / 3.6) * step;
    await addTrackPoints(db, hikeId, [fixAt(seconds, east, 0)]);
    await watchForRide(db, hikeId);
  }
}

beforeEach(async () => {
  jest.resetAllMocks();
  permissions.mockResolvedValue({ granted: true } as never);
  dismiss.mockResolvedValue();
  db = createTestDb();
  await prepareDatabase(db);
  hikeId = (await createHike(db, 'A', 1000)).id;
  [seconds, east] = [0, 0];
  live().reset();
  jest.clearAllMocks();
  signedInAs('A');
  appIs('background');
});

it('says nothing on foot', async () => {
  await go(5, 600);
  expect(live().ride.showing).toBe(false);
  expect(notify).not.toHaveBeenCalled();
});

it('warns once per ride, and again for a later one', async () => {
  await go(30, 600);
  expect(live().ride.showing).toBe(true);
  expect(notify).toHaveBeenCalledTimes(1);
  expect(notify).toHaveBeenCalledWith(
    expect.objectContaining({
      content: expect.objectContaining({ data: { type: 'ride_warning' } }),
      trigger: null,
    }),
  );

  await go(5, 900);
  expect(live().ride.showing).toBe(false);
  expect(dismiss).toHaveBeenCalledTimes(1); // no longer true, so taken away

  await go(30, 300);
  expect(live().ride.showing).toBe(true);
  expect(notify).toHaveBeenCalledTimes(2);
});

it('uses its own channel on Android', async () => {
  const os = jest.replaceProperty(Platform, 'OS', 'android');
  await go(30, 200);
  os.restore();
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
    'recording',
    expect.objectContaining({ name: 'While you record' }),
  );
  expect(notify.mock.calls[0][0].trigger).toEqual({ channelId: 'recording' });
});

it('only shows the card with the app open, or without permission', async () => {
  appIs('active');
  await go(30, 200);
  expect(live().ride.showing).toBe(true);
  live().reset();
  appIs('background');
  permissions.mockResolvedValue({ granted: false } as never);
  await go(30, 50);
  expect(live().ride.showing).toBe(true);
  expect(notify).not.toHaveBeenCalled();
});

it('stays quiet for the rest of the hike after "Keep recording"', async () => {
  await go(30, 200);
  live().dismissRide();
  expect(dismiss).toHaveBeenCalled();
  await go(5, 1200);
  await go(30, 300);
  expect(live().ride.showing).toBe(false);
  expect(notify).toHaveBeenCalledTimes(1);
});

it("is only for the hike's owner, while it records", async () => {
  signedInAs('B');
  await go(30, 200);
  expect(live().ride.showing).toBe(false);
  signedInAs('A');
  await setHikeStatus(db, hikeId, 'paused');
  await watchForRide(db, hikeId);
  expect(live().ride.showing).toBe(false);
  expect(notify).not.toHaveBeenCalled();
});

it('never throws', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  permissions.mockRejectedValue(new Error('no notifications here'));
  await go(30, 200);
  expect(live().ride.showing).toBe(true);
  await watchForRide({ getAllAsync: () => Promise.reject(new Error('disk')) } as never, hikeId);
  expect(warn).toHaveBeenCalledTimes(2);
});

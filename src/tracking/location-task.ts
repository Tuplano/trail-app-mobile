import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { getDb } from '@/db/database';
import { signedInUserId } from '@/features/auth/auth-store';

import { useLiveTrackStore } from './live-track-store';
import {
  getPressureReadings,
  keepPressureReadingsAlive,
  startPressureReadings,
  stopPressureReadings,
} from './pressure';
import { saveLocations } from './save-locations';
import { watchForRide } from './watch-for-ride';

/** The background task that receives GPS fixes while a hike is recording. */
export const LOCATION_TASK = 'trail-hike-location';

// Must run when this file loads, not inside a component: when Android or iOS
// wakes the app in the background to deliver fixes, no screen is mounted.
// The root layout imports this file so it always loads at startup.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
  LOCATION_TASK,
  async ({ data, error }) => {
    if (error) {
      console.warn('Location task error', error.message);
      return;
    }
    // For the Record screen's "GPS ±4 m" pill, even if the fix isn't saved.
    const latest = data?.locations?.at(-1);
    if (latest) useLiveTrackStore.getState().setAccuracy(latest.coords.accuracy ?? null);
    try {
      const db = await getDb();
      const { saved, hikeId, userId, stats, path } = await saveLocations(
        db,
        data?.locations ?? [],
        getPressureReadings(),
      );
      // Points are always saved, but only the hike's owner may see them: the
      // login can end mid-hike, and someone else may be signed in by now. When
      // the app was woken in the background it may not know yet who is signed
      // in; nothing is on screen then, and restore() reads the track later.
      const isOwners = userId !== null && userId === signedInUserId();
      if (isOwners && stats && path) useLiveTrackStore.getState().update(stats, path);
      // Only while a hike records: fixes can still arrive just after it stops.
      if (saved > 0) keepPressureReadingsAlive();
      // Last, with the points safely stored: a hint, for the owner only.
      if (isOwners && hikeId) await watchForRide(db, hikeId);
    } catch (e) {
      console.warn('Could not save GPS points', e);
    }
  },
);

/**
 * Starts GPS, and the barometer to pair with it. Fixes go to the task above,
 * even with the app in the background.
 */
export async function startLocationUpdates(): Promise<void> {
  await startPressureReadings();
  try {
    await startGps();
  } catch (error) {
    stopPressureReadings(); // no point reading pressure without GPS
    throw error;
  }
}

async function startGps(): Promise<void> {
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    // An iPhone's best GPS; High only promises to be within 10 m there, which
    // drew zigzags along straight streets. It costs an iPhone somewhat more
    // battery. On Android High and Highest are the same. BestForNavigation is
    // meant for a phone on a charger.
    accuracy: Location.Accuracy.Highest,
    distanceInterval: 5, // meters between fixes
    timeInterval: 5000, // Android: at most one fix every 5 s
    activityType: Location.ActivityType.Fitness, // iOS: tuned for walking
    pausesUpdatesAutomatically: false, // iOS: don't stop during a long rest
    showsBackgroundLocationIndicator: true, // iOS: blue status bar pill
    // Android: a foreground service keeps GPS alive with the screen locked.
    // It must show a notification while it runs.
    foregroundService: {
      notificationTitle: 'Recording your hike',
      notificationBody: 'Your route is being saved to this phone.',
      killServiceOnDestroy: false, // keep recording if the app is swiped away
    },
  });
}

/**
 * Starts GPS unless it's already running. After the app is killed, Android
 * may have kept the GPS service alive (it's set not to stop with the app),
 * or may have stopped it; this covers both.
 */
export async function ensureLocationUpdates(): Promise<void> {
  await startPressureReadings();
  if (!(await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK))) {
    await startLocationUpdates();
  }
}

/** Stops GPS and the barometer. Safe to call when they aren't running. */
export async function stopLocationUpdates(): Promise<void> {
  stopPressureReadings();
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

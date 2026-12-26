import { AppState } from 'react-native';

import { getRecordingHike } from '@/db/hikes';
import { getNewestTrackPoints } from '@/db/track-points';
import type { Db } from '@/db/types';
import { signedInUserId } from '@/features/auth/auth-store';

import { useLiveTrackStore } from './live-track-store';
import { hideRideNotification, showRideNotification } from './ride-notification';
import { nextRideWatch } from './ride-watch';
import { inVehicle } from './vehicle';

/** Enough for two minutes and more, at the one fix per second an iPhone gives in a car. */
const NEWEST_POINTS = 200;

/**
 * After new points were saved to `hikeId`: checks whether the hiker is in a
 * vehicle, and if so shows the card on Record (and over its 3D view), plus one
 * notification when the app isn't open. Never throws, because warning must not
 * get in the way of recording.
 */
export async function watchForRide(db: Db, hikeId: string): Promise<void> {
  try {
    if (useLiveTrackStore.getState().ride.dismissed) return;
    const points = await getNewestTrackPoints(db, hikeId, NEWEST_POINTS);
    const riding = inVehicle(points);
    // Read last: the hike may have been paused or finished meanwhile, or the
    // session may have ended. Then there's nothing to warn about.
    const hike = await getRecordingHike(db);
    if (hike?.id !== hikeId || hike.userId === null || hike.userId !== signedInUserId()) return;

    const { ride, setRide } = useLiveTrackStore.getState();
    const { watch, notify } = nextRideWatch(ride, riding, points.at(-1)?.recordedAt ?? 0);
    if (watch !== ride) setRide(watch);
    // With the app open, the card is enough.
    if (notify && AppState.currentState !== 'active') {
      await showRideNotification(() => useLiveTrackStore.getState().ride.showing);
    }
  } catch (error) {
    console.warn('Could not check for a ride', error);
  }
}

// However the card goes away (on foot again, "Keep recording", Pause, Finish,
// the session ending), the notification is no longer true either.
useLiveTrackStore.subscribe((now, before) => {
  if (!before.ride.showing || now.ride.showing) return;
  hideRideNotification().catch((error: unknown) =>
    console.warn('Could not remove the ride notification', error),
  );
});

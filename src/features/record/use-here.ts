import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import { type Here, nextHere } from './gps-fix';
import { useInView } from './use-in-view';

/**
 * How often the dot moves: every 2 s (Android) and 2 m at most, enough for
 * walking. Never shows Android's "turn on Location Accuracy" dialog: only
 * opening the Record tab shouldn't pop that up. Highest is an iPhone's best
 * GPS instead of "within 10 m", so the dot agrees with the recorded line; on
 * Android it is the same as High.
 */
const WATCH_OPTIONS: Location.LocationOptions = {
  accuracy: Location.Accuracy.Highest,
  timeInterval: 2000,
  distanceInterval: 2,
  mayShowUserSettingsDialog: false,
};

/**
 * Where the phone is right now, for the Record map's "you are here" dot, and
 * how good the GPS is. Null until known.
 *
 * It starts from the phone's last known position, so the map has a place to
 * show straight away instead of waiting for a fresh GPS fix, then follows
 * live updates. It only listens while `enabled`, the screen is in view and
 * the app is open, so it costs no battery otherwise (recording has its own
 * background task).
 *
 * `standing` is for before Start: a hiker waiting at the trailhead doesn't
 * move, and with a smallest distance the phone would then report nothing
 * more, so the accuracy would never be seen getting better.
 *
 * Without location permission it stays null; the access card asks for it.
 * When `recheck` changes (pass the access step), it tries again, e.g. right
 * after the hiker allows location.
 */
export function useHere(
  enabled: boolean,
  { standing, recheck }: { standing: boolean; recheck?: unknown },
): Here | null {
  const [here, setHere] = useState<Here | null>(null);
  const inView = useInView();

  useEffect(() => {
    if (!enabled || !inView) return;
    let cancelled = false;
    let watch: Location.LocationSubscription | null = null;
    const take = (position: Location.LocationObject | null, live: boolean) => {
      if (!position || cancelled) return;
      const { latitude: lat, longitude: lng, accuracy } = position.coords;
      const fix = { lat, lng, at: position.timestamp, accuracyM: accuracy };
      const now = Date.now();
      setHere((previous) => nextHere(previous, fix, { live, now }));
    };

    (async () => {
      const { granted } = await Location.getForegroundPermissionsAsync();
      if (!granted || cancelled) return;
      // How good the GPS was before it was off says nothing about now.
      setHere((previous) => previous && { ...previous, accuracyM: null });
      take(await Location.getLastKnownPositionAsync(), false);
      const sub = await Location.watchPositionAsync(
        { ...WATCH_OPTIONS, distanceInterval: standing ? 0 : WATCH_OPTIONS.distanceInterval },
        (position) => take(position, true),
      );
      if (cancelled) sub.remove();
      else watch = sub;
    })().catch((error: unknown) => {
      // E.g. location turned off: the map just shows no dot until it's back.
      console.log('Map location unavailable', error);
    });

    return () => {
      cancelled = true;
      watch?.remove();
    };
    // `recheck` isn't read inside: a new value only restarts the listening.
  }, [enabled, inView, standing, recheck]);

  return here;
}

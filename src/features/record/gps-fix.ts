import type { LngLat } from '@maplibre/maplibre-react-native';

import { haversineDistance } from '@/tracking/geo/distance';

/** Where the phone is, for the Record map and the note about GPS. */
export type Here = {
  spot: LngLat;
  /** When it was there (epoch ms). */
  at: number;
  /** How accurate the latest live fix was, in meters; null until one arrives. */
  accuracyM: number | null;
};

/** Good enough to start a hike with, in meters. */
const GOOD_ACCURACY_M = 20;

/** The dot stays where it is for less than this, so it doesn't tremble while standing still. */
const MIN_MOVE_M = 2;

/**
 * A fix older than this is one the phone remembered. Both systems can hand
 * one over first, even when asked for live updates.
 */
const MAX_LIVE_AGE_MS = 10_000;

/** Whether the GPS has settled enough for the first part of a hike to be accurate. */
export function isGoodGps(accuracyM: number | null): boolean {
  return accuracyM !== null && accuracyM >= 0 && accuracyM <= GOOD_ACCURACY_M;
}

/**
 * Where the phone is after another fix. Gives back `previous` itself when
 * nothing on the screen would change, so the screen isn't drawn again.
 *
 * - `live`: it came from the running GPS, and isn't the last known position.
 *   Only a live fix says something about how good the GPS is now.
 */
export function nextHere(
  previous: Here | null,
  fix: { lat: number; lng: number; at: number; accuracyM: number | null },
  { live, now }: { live: boolean; now: number },
): Here {
  const isLive = live && now - fix.at <= MAX_LIVE_AGE_MS;
  if (previous && !isLive && fix.at <= previous.at) return previous;

  // Whole meters, like the GPS chip. Below zero is iOS for "unknown".
  const known = isLive && fix.accuracyM !== null && fix.accuracyM >= 0;
  const accuracyM = known ? Math.ceil(fix.accuracyM!) : null;
  if (previous) {
    const [lng, lat] = previous.spot;
    if (haversineDistance({ lat, lng }, fix) < MIN_MOVE_M) {
      return accuracyM === previous.accuracyM ? previous : { ...previous, accuracyM };
    }
  }
  return { spot: [fix.lng, fix.lat], at: fix.at, accuracyM };
}

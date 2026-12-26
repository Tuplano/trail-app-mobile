import type { Units } from '@/db/settings';
import type { FinishedRide } from '@/tracking/recorder-store';

import { distanceUnit, toDistance } from './format';

/** What the Finish panel says about a ride found in the hike. */
export function rideText(ride: FinishedRide, units: Units): string {
  if (ride.kind === 'all') {
    return 'This looks like a ride, not a hike. Discard it if you recorded it by mistake.';
  }
  if (ride.kind === 'middle') {
    return "There's a ride in the middle of this hike. It can't be left out, so the distance includes it.";
  }
  // One decimal: where a ride ends is an estimate.
  const long = (meters: number) => `${toDistance(meters, units).toFixed(1)} ${distanceUnit(units)}`;
  const { startM, endM } = ride.trimmed;
  if (startM > 0 && endM > 0) {
    return `The first ${long(startM)} and the last ${long(endM)} look like rides.`;
  }
  return startM > 0
    ? `The first ${long(startM)} looks like a ride.`
    : `The last ${long(endM)} looks like a ride.`;
}

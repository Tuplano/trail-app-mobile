import type { LngLat } from '@maplibre/maplibre-react-native';

import type { PathPoint } from '@/db/track-points';

/** The most points the 3D view's line has. The whole line goes to its web page with each update. */
const MAX_POINTS = 1500;

/** The newest part of the line, near the hiker, keeps all its points. */
const RECENT_POINTS = 200;

/** About 10 cm, and a third of the text to send. */
const DECIMALS = 1e6;

const short = (degrees: number) => Math.round(degrees * DECIMALS) / DECIMALS;

/**
 * The hike's line for the 3D view, with fewer points when it is long. Only for
 * drawing: distance and climb are measured from all of them.
 *
 * It keeps every 2nd, 4th or 8th… point, counted from the start. So the same
 * ones stay from one update to the next, and the line doesn't wobble.
 */
export function thinLine(
  path: readonly Pick<PathPoint, 'lng' | 'lat'>[],
  { max = MAX_POINTS, recent = RECENT_POINTS }: { max?: number; recent?: number } = {},
): LngLat[] {
  const older = path.length > max ? path.length - recent : 0;
  let every = 1;
  while (older / every > max - recent) every *= 2;
  return path
    .filter((_, i) => i >= older || i % every === 0)
    .map(({ lng, lat }) => [short(lng), short(lat)]);
}

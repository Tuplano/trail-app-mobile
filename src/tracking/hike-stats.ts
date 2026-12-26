import { setHikeStats } from '@/db/hikes';
import { getRecordedPath, type PathPoint, type RecordedPoint, toPath } from '@/db/track-points';
import type { Db } from '@/db/types';

import { computeHikeStats } from './geo/hike-stats';
import { smoothTrack } from './smooth-track';

/**
 * The numbers the Record screen and History show for a hike. They come from
 * the shared rules (src/tracking/geo, copied from the API), the same code
 * the server runs when it processes the hike, so the two agree. Both run them on
 * smoothed positions: while recording the phone smooths them each time
 * (computeLiveTrack), and finishing saves them that way (finish-hike.ts).
 */
export type HikeStats = {
  /** Fixes saved on the phone (before the rules drop any). */
  pointCount: number;
  distanceM: number;
  /** Total climbing, in meters. Descents don't subtract. */
  elevationGainM: number;
  /** Time spent moving, in seconds. Rests and pauses aren't included. */
  movingTimeS: number;
};

export const EMPTY_STATS: HikeStats = {
  pointCount: 0,
  distanceM: 0,
  elevationGainM: 0,
  movingTimeS: 0,
};

/**
 * Stats for a hike's points as they are, in recording order. For finished,
 * downloaded and imported hikes: their points must not be smoothed (again).
 */
export function computeStats(points: readonly PathPoint[]): HikeStats {
  return computeTrack(points).stats;
}

/**
 * The stats, and the track as the rules measured it: bad fixes left out,
 * each stop one spot, heights smoothed. That's what the maps and the
 * elevation chart draw, so a rest leaves no squiggle and the chart's climb
 * matches the number.
 */
export function computeTrack(points: readonly PathPoint[]): { stats: HikeStats; path: PathPoint[] } {
  const { stats, kept } = computeHikeStats(points);
  return {
    stats: {
      pointCount: points.length,
      distanceM: stats.distanceM,
      elevationGainM: stats.elevationGainM,
      movingTimeS: stats.movingTimeS,
    },
    path: kept,
  };
}

/**
 * computeTrack for a hike that isn't finished yet. Its saved points are still
 * as the GPS gave them, so the wobble is taken out first.
 */
export function computeLiveTrack(
  points: readonly RecordedPoint[],
): { stats: HikeStats; path: PathPoint[] } {
  return computeTrack(toPath(smoothTrack(points)));
}

/**
 * Recomputes an unfinished hike's stats from all its saved points and stores
 * them on the hike. Recomputing (instead of adding to the old numbers) means
 * they can never drift from the points, even after a crash between two writes.
 * Returns the measured track too (see computeTrack), for the live map. Null if
 * the hike was finished meanwhile: its numbers are final, and its points may
 * already be the smoothed ones.
 */
export async function refreshHikeStats(
  db: Db,
  hikeId: string,
): Promise<{ stats: HikeStats; path: PathPoint[] } | null> {
  const track = computeLiveTrack(await getRecordedPath(db, hikeId));
  return (await setHikeStats(db, hikeId, track.stats)) ? track : null;
}

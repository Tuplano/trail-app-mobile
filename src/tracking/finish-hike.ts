import { getHike, setHikeStats, setHikeStatus } from '@/db/hikes';
import {
  getRecordedPath,
  getTrackPath,
  type PathPoint,
  type RecordedPoint,
  setTrackPositions,
  toPath,
} from '@/db/track-points';
import type { Db } from '@/db/types';

import { computeTrack, type HikeStats } from './hike-stats';
import { smoothTrack } from './smooth-track';

export type FinishedTrack = {
  /** When the hike ended (epoch ms). */
  endedAt: number;
  /** The stats and path as saved, so the screen can show exactly those. */
  stats: HikeStats;
  path: PathPoint[];
  /** All stored points, also the ones the rules left out of `path`. */
  points: PathPoint[];
};

/**
 * Finishes a hike: the only way the app should do it. While recording, the
 * phone keeps every position as the GPS gave it. Here they are replaced, once,
 * by the smoothed ones the Record screen was already showing. From then on
 * the history, map, GPX export, replay and upload all read the same points,
 * so the server works out the same numbers.
 *
 * Positions, stats and status are saved together or not at all. Smoothing
 * twice would flatten the route, so a hike that is already finished is left
 * as it is.
 */
export async function finishHike(
  db: Db,
  hikeId: string,
  endedAt: number = Date.now(),
): Promise<FinishedTrack> {
  let finished: FinishedTrack | null = null;
  await db.withTransactionAsync(async (tx) => {
    const hike = await getHike(tx, hikeId);
    if (!hike) throw new Error(`Hike ${hikeId} not found`);
    if (hike.status === 'finished') {
      const saved = await getTrackPath(tx, hikeId);
      finished = { endedAt: hike.endedAt ?? endedAt, ...computeTrack(saved), points: saved };
      return;
    }

    const saved = await getRecordedPath(tx, hikeId);
    const { points, track } = smoothAndMeasure(saved);
    // Seqs run 0, 1, 2… with no gaps, so a point's place in the list is its seq.
    const moved = points.flatMap(({ lat, lng }, seq) =>
      lat === saved[seq].lat && lng === saved[seq].lng ? [] : [{ seq, lat, lng }],
    );
    await setTrackPositions(tx, hikeId, moved);
    // Before the status: a finished hike's stats can't be changed this way.
    await setHikeStats(tx, hikeId, track.stats);
    await setHikeStatus(tx, hikeId, 'finished', endedAt);
    finished = { endedAt, ...track, points };
  });
  return finished!;
}

/** A hike must always be able to finish: if smoothing goes wrong, it keeps the raw points. */
function smoothAndMeasure(saved: readonly RecordedPoint[]) {
  try {
    const points = toPath(smoothTrack(saved));
    return { points, track: computeTrack(points) };
  } catch (error) {
    console.warn('Could not smooth the track, keeping it as recorded', error);
    const points = toPath(saved);
    return { points, track: computeTrack(points) };
  }
}

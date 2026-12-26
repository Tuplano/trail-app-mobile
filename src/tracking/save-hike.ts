import { getHike, setHikeSpan, setHikeTitle } from '@/db/hikes';
import { isQueued } from '@/db/outbox';
import { getTrackPath, keepTrackPoints } from '@/db/track-points';
import type { Db } from '@/db/types';

import { computeStats } from './hike-stats';

/** The points to keep: their places in the track (seqs), first and last included. */
export type KeepRange = { from: number; to: number };

/**
 * Saves a finished hike under its name and, when `keep` is given, leaves out
 * the points before and after it for good. All in one go: if anything fails,
 * nothing has changed.
 *
 * Returns 'ride-kept' when the points had to stay although `keep` was given:
 * once the upload may have started (retrying uploads queues every finished
 * hike, also one not saved yet), the server can have the old points, and
 * points sent under other seqs would mix with them. The name is saved anyway.
 */
export async function saveFinishedHike(
  db: Db,
  hikeId: string,
  title: string | null,
  keep: KeepRange | null = null,
): Promise<'saved' | 'ride-kept'> {
  let result: 'saved' | 'ride-kept' = 'saved';
  await db.withTransactionAsync(async (tx) => {
    await setHikeTitle(tx, hikeId, title);
    if (!keep) return;

    const hike = await getHike(tx, hikeId);
    const points = await getTrackPath(tx, hikeId);
    const { from, to } = keep;
    const isRange = from >= 0 && from < to && to < points.length;
    const untouched =
      hike?.status === 'finished' &&
      hike.syncStatus === 'pending' &&
      !(await isQueued(tx, 'hike', hikeId));
    if (!isRange || !untouched) {
      result = 'ride-kept';
      return;
    }

    await keepTrackPoints(tx, hikeId, from, to);
    // They were smoothed at Finish; doing that again would flatten the route.
    const kept = points.slice(from, to + 1);
    await setHikeSpan(tx, hikeId, {
      startedAt: kept[0].recordedAt,
      endedAt: kept[kept.length - 1].recordedAt,
      stats: computeStats(kept),
    });
  });
  return result;
}

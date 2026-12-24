import { useQuery } from '@tanstack/react-query';

import { api } from '@/api/client';
import { ApiError, errorMessage, isNetworkError, toApiError } from '@/api/errors';
import { getDb } from '@/db/database';
import { getHike } from '@/db/hikes';
import { getTrackPath } from '@/db/track-points';
import { signedInUserId, useAuthStore } from '@/features/auth/auth-store';
import { hikeTitle } from '@/features/history/hike-summary';
import { computeTrack } from '@/tracking/hike-stats';

import { hasRoute, pieceOfPath, piecesOf } from './route-pieces';
import type { Spot, Totals } from './timeline';

/** What a replay is made from. */
export type ReplaySource = {
  title: string;
  /** Whose hike, for someone else's. */
  by: string | null;
  pieces: Spot[][];
  /** The points have the hiker's own times: only your hike, from this phone. */
  timed: boolean;
  totals: Totals;
};

/** The account that asked is no longer the one signed in. */
class AccountChangedError extends Error {}

/**
 * The hike to replay. Yours comes from this phone when its points are here,
 * so it works without signal and keeps your real pace. Anything else, and
 * yours from another phone, is the route the server lets this account see,
 * without any times.
 *
 * A reply that arrives after `userId` signed out is thrown away.
 */
export async function loadReplaySource(hikeId: string, userId: string): Promise<ReplaySource> {
  const own = await ownSource(hikeId, userId);
  if (signedInUserId() !== userId) throw new AccountChangedError();
  if (own) return own;

  const { data, error, response } = await api.GET('/api/v1/hikes/{id}/view', {
    params: { path: { id: hikeId } },
  });
  if (signedInUserId() !== userId) throw new AccountChangedError();
  if (!data) throw toApiError(error, response);
  return {
    title: hikeTitle({ title: data.title, startedAt: Date.parse(data.startedAt) }),
    by: data.author.id === userId ? null : data.author.displayName,
    pieces: piecesOf(data.route),
    timed: false,
    // No moving time: it isn't shown for a hike without its times.
    totals: { distanceM: data.distanceM, climbM: data.elevationGainM, movingTimeS: null },
  };
}

/** The hike from this phone, or null when it isn't here, isn't yours or has no route here. */
async function ownSource(hikeId: string, userId: string): Promise<ReplaySource | null> {
  const db = await getDb();
  const hike = await getHike(db, hikeId);
  if (!hike || hike.userId !== userId || hike.status !== 'finished') return null;
  // The track as the rules measured it: bad fixes gone, and each rest one
  // spot, so the dot stands still where the hiker did.
  const piece = pieceOfPath(computeTrack(await getTrackPath(db, hikeId)).path);
  if (!hasRoute([piece])) return null;
  return {
    title: hikeTitle(hike),
    by: null,
    pieces: [piece],
    timed: true,
    totals: {
      distanceM: hike.distanceM,
      climbM: hike.elevationGainM,
      movingTimeS: hike.movingTimeS,
    },
  };
}

/** Loads the replay's hike for the signed-in account. */
export function useReplaySource(hikeId: string | undefined) {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: ['replay', userId ?? '', hikeId ?? ''],
    enabled: !!hikeId && !!userId,
    queryFn: () => loadReplaySource(hikeId!, userId!),
    // A long hike's points are a lot to keep, and must not start over mid-replay.
    gcTime: 0,
    staleTime: Infinity,
    refetchOnReconnect: false,
    // The server's no stays a no; only a lost connection is worth another try.
    retry: (failures, error) => isNetworkError(error) && failures < 1,
  });
}

export type ReplayProblem = { title: string; body: string; canRetry: boolean };

/** What to say when a replay's hike can't be loaded. */
export function replayProblem(error: unknown): ReplayProblem {
  // The same words for deleted, hidden and blocked: they must not tell which.
  if (error instanceof ApiError && error.status === 404) {
    return {
      title: 'Not available',
      body: "This hike isn't available anymore.",
      canRetry: false,
    };
  }
  if (isNetworkError(error)) {
    return {
      title: 'No signal',
      body: "The replay loads when you're back online.",
      canRetry: true,
    };
  }
  return { title: "Couldn't load the replay", body: errorMessage(error), canRetry: true };
}

/** When a hike has loaded but there is nothing to walk along. */
export const NO_ROUTE: ReplayProblem = {
  title: 'No route to replay',
  body: 'This hike has no route to show.',
  canRetry: false,
};

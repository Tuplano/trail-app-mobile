import type { components } from '@/api/schema';
import type { PathPoint } from '@/db/track-points';

import type { Spot } from './timeline';

type RouteGeoJson = NonNullable<components['schemas']['HikeViewDto']['route']>;

/**
 * A route from the server as pieces in walking order. More than one when a
 * privacy zone cut it: nothing may be drawn between them.
 */
export function piecesOf(route: RouteGeoJson | null): Spot[][] {
  if (!route) return [];
  const pieces = route.type === 'LineString' ? [route.coordinates] : route.coordinates;
  return pieces.map((piece) => piece.map(([lng, lat]) => ({ lng, lat })));
}

/** A hike's points on this phone, with their times and heights, as one piece. */
export function pieceOfPath(path: readonly PathPoint[]): Spot[] {
  return path.map(({ lng, lat, recordedAt, altitudeM }) => ({
    lng,
    lat,
    time: recordedAt,
    altitudeM,
  }));
}

/** Whether there is anything to replay: some piece that goes somewhere. */
export function hasRoute(pieces: readonly (readonly { lng: number; lat: number }[])[]): boolean {
  return pieces.some((piece) =>
    piece.some((spot) => spot.lng !== piece[0].lng || spot.lat !== piece[0].lat),
  );
}

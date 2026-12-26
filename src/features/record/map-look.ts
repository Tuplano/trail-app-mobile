import type { LngLat } from '@maplibre/maplibre-react-native';

import type { Place } from '@/features/map-search/place-search';

import { pointsApart } from './live-3d-camera';

/** A camera position both maps understand. Zoom levels are the flat map's. */
export type MapTarget = { center: LngLat; zoom: number };

/** Where a map is looking, to hand over to the other one. */
export type MapLook = MapTarget & {
  /** It moves along with the hiker, until they drag it. */
  following: boolean;
};

/** What a map can be told to do. */
export type MapHandle = {
  /** Goes to a place, and stops following the hiker. */
  goTo: (target: MapTarget) => void;
};

/** A picked peak or trailhead, with the 5 km or so around it. */
const PLACE_ZOOM = 13;

/** The closest a small area, such as a camp site, is shown. */
const CLOSEST_AREA_ZOOM = 15;
const FURTHEST_AREA_ZOOM = 2;

/** Room around an area; more above and below, for the search box and the credits. */
const SIDE_ROOM = 30;
const TOP_ROOM = 64;

/**
 * Where the map goes for a searched place: a town or a park fills the map, a
 * point gets its surroundings. Worked out here rather than by each map's own
 * "fit", so both end up at the same view.
 */
export function placeTarget(place: Place, size: { width: number; height: number }): MapTarget {
  if (!place.bounds) return { center: [place.lng, place.lat], zoom: PLACE_ZOOM };
  const [west, south, eastEdge, north] = place.bounds;
  // An area across the 180° line has its east side at a lower number.
  const east = eastEdge < west ? eastEdge + 360 : eastEdge;
  const { x, y } = pointsApart([west, south], [east, north], 0);
  const wide = Math.max(size.width - 2 * SIDE_ROOM, 50) / Math.abs(x);
  const high = Math.max(size.height - 2 * TOP_ROOM, 50) / Math.abs(y);
  const zoom = Math.log2(Math.min(wide, high));
  const middle = (west + east) / 2;
  return {
    center: [middle > 180 ? middle - 360 : middle, (south + north) / 2],
    zoom: Math.min(Math.max(zoom, FURTHEST_AREA_ZOOM), CLOSEST_AREA_ZOOM),
  };
}

/**
 * Where a map that takes over opens, or null when nothing is known yet.
 * While following that's on the hiker, wherever the other map had got to.
 */
export function handOver(look: MapLook | null, spot: LngLat | null): MapLook | null {
  return look && (look.following && spot ? { ...look, center: spot } : look);
}

/**
 * What to remember after a map moved. While following, each step of the hiker
 * moves it; that isn't news, so `last` itself comes back and nothing is drawn
 * again.
 */
export function latestLook(last: MapLook | null, next: MapLook): MapLook {
  const sameZoom = last !== null && Math.abs(last.zoom - next.zoom) < 0.05;
  return last?.following && next.following && sameZoom ? last : next;
}

/** Whether two looks show the same: while following, both are on the hiker. */
export function sameLook(a: MapLook, b: MapLook): boolean {
  if (a.following !== b.following || Math.abs(a.zoom - b.zoom) >= 0.05) return false;
  return a.following || (a.center[0] === b.center[0] && a.center[1] === b.center[1]);
}

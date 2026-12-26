import type { LngLat } from '@maplibre/maplibre-react-native';

/** How the 3D map opens: tilted, facing north, so the mountains ahead are in sight. */
export const OPENING = { pitch: 62, bearing: 0 } as const;

/** Further out the mountains are flat, closer in the ground is a blur. */
export const ZOOM_RANGE = { minZoom: 9, maxZoom: 17 } as const;

/** Up to this zoom level both maps show the same. */
const SAME_ZOOM = 13;
/** Closer in, each level of the flat map is this much of one in 3D. */
const CLOSE_SHARE = 0.4;

/**
 * The 3D map's zoom level for one of the flat map. Close in, the 3D map stays
 * further back: at the flat map's following zoom (16) the slope the hiker
 * stands on would fill the screen, and hide the mountains.
 */
export function to3DZoom(flatZoom: number): number {
  const zoom = flatZoom <= SAME_ZOOM ? flatZoom : SAME_ZOOM + (flatZoom - SAME_ZOOM) * CLOSE_SHARE;
  return Math.min(Math.max(zoom, ZOOM_RANGE.minZoom), ZOOM_RANGE.maxZoom);
}

/** Closer than this the flat map has nothing more to show. */
const CLOSEST_FLAT_ZOOM = 20;

/** The other way round, so going to 3D and back ends where it began. */
export function toFlatZoom(zoom: number): number {
  if (zoom <= SAME_ZOOM) return zoom;
  return Math.min(SAME_ZOOM + (zoom - SAME_ZOOM) / CLOSE_SHARE, CLOSEST_FLAT_ZOOM);
}

/** MapLibre's world is 512 points wide at zoom 0. */
const WORLD_POINTS = 512;

/** How far MapLibre's camera stands from the middle of the view, in view heights. */
const CAMERA_AWAY = 1.5;

/** The world's flat map, from 0 to 1 from the west and from the north. */
const flat = ([lng, lat]: LngLat) => [
  (lng + 180) / 360,
  0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI),
];

/** How far apart two places are on the screen of a map seen from right above, in points. */
export function pointsApart(from: LngLat, to: LngLat, zoom: number): { x: number; y: number } {
  const size = WORLD_POINTS * 2 ** zoom;
  const [fromX, fromY] = flat(from);
  const [toX, toY] = flat(to);
  return { x: (toX - fromX) * size, y: (toY - fromY) * size };
}

/**
 * Whether a place is in front of the camera. After dragging far ahead the
 * hiker is behind it, and the map would show their dot upside down in the sky.
 */
export function isInFront(
  spot: LngLat,
  camera: { center: LngLat; zoom: number; pitch: number; bearing: number; height: number },
): boolean {
  const { x, y } = pointsApart(camera.center, spot, camera.zoom);
  const bearing = (camera.bearing * Math.PI) / 180;
  const ahead = x * Math.sin(bearing) - y * Math.cos(bearing);
  const away = CAMERA_AWAY * camera.height;
  // A little before it, where a spot is far off the screen already.
  return away + ahead * Math.sin((camera.pitch * Math.PI) / 180) > away * 0.1;
}

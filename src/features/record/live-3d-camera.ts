import type { LngLat } from '@maplibre/maplibre-react-native';

/** How the 3D view opens: tilted, facing north, with the nearby mountains in sight. */
export const OPENING = { zoom: 13.3, pitch: 62, bearing: 0 } as const;

/** Further out the mountains are flat, closer in the ground is a blur. */
export const ZOOM_RANGE = { minZoom: 9, maxZoom: 17 } as const;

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

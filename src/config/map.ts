import { DARK_MAP_STYLE } from './dark-map';

/**
 * The map's look and its tile server, per app theme. OpenFreeMap: free, no
 * API key, OpenStreetMap data (no contour lines). "dark" is our clearer copy
 * of its dark style (see dark-map.ts); "liberty" (light) shows more detail.
 * To switch to an outdoor style later (e.g. MapTiler Outdoor), change these.
 */
export const MAP_STYLES = {
  dark: DARK_MAP_STYLE,
  light: 'https://tiles.openfreemap.org/styles/liberty',
} as const;

/**
 * The style named when downloading a region: MapLibre's downloader only takes
 * an address. The dark style drawn uses the very same tiles, fonts and icons,
 * so a downloaded region still draws without signal.
 */
export const OFFLINE_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';

/** Where a map opens when the phone's position isn't known: Metro Manila. */
export const FALLBACK_CENTER: [number, number] = [121.0, 14.6];

/** How zoomed out a map opens before it knows where the hiker is. */
export const UNKNOWN_ZOOM = 10;

/** How close the map starts when following the hiker. ~15 shows a few streets. */
export const FOLLOW_ZOOM = 16;

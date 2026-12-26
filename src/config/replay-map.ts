/**
 * The look of the 3D replay and of Record's 3D view, and where their
 * mountains come from. Only those two use these: the colours of land by
 * height, light, sky and map text, which are a map's own and not part of the
 * app's theme. The route and the dot use the theme's (see replayColors and
 * live3DColors).
 */

/**
 * Land heights as pictures ("Terrarium" tiles): Mapzen's Terrain Tiles, kept
 * by AWS Open Data. Free, no key, and open to any app.
 * https://registry.opendata.aws/terrain-tiles
 */
export const TERRAIN_TILES_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

/** The closest zoom level used. They go one further, but a phone can't show the difference. */
export const TERRAIN_MAX_ZOOM = 14;

/**
 * Height in meters → land colour, from forest up to bare rock. For a hike that
 * goes higher they are stretched, see landRamp.
 */
export const LAND_COLORS: readonly (readonly [height: number, color: string])[] = [
  [0, '#16301f'],
  [150, '#1e3c22'],
  [300, '#2c5228'],
  [450, '#466b30'],
  [600, '#74803f'],
  [720, '#a39255'],
  [820, '#cdbb86'],
];

/** The sun on the slopes: how strong, and its dark and bright sides. */
export const HILL_LIGHT = {
  strength: 0.55,
  shadow: '#050a06',
  highlight: '#f3f1cf',
} as const;

export const SKY = {
  sky: '#24405a',
  horizon: '#9db7ad',
  fog: '#5b7468',
} as const;

export type Credit = { label: string; url: string };

/**
 * Who the maps come from, in the words their terms ask for
 * (https://openfreemap.org, "Attribution").
 */
export const MAP_CREDITS: readonly Credit[] = [
  { label: 'OpenFreeMap', url: 'https://openfreemap.org' },
  { label: '© OpenMapTiles', url: 'https://www.openmaptiles.org/' },
  { label: 'Data from OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' },
];

/**
 * The heights join many countries' data, each with its own line to show. They
 * don't fit on a phone's map, so this opens the full list.
 */
export const TERRAIN_CREDIT: Credit = {
  label: 'Terrain Tiles: Mapzen, USGS and others',
  url: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md',
};

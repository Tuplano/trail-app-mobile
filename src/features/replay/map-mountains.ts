import {
  type ExpressionSpecification,
  type Map as MapLibreMap,
  type RasterDEMSourceSpecification,
  setWorkerUrl,
} from 'maplibre-gl';

import { MAP_STYLES } from '@/config/map';
import {
  HILL_LIGHT,
  LAND_COLORS,
  SKY,
  TERRAIN_MAX_ZOOM,
  TERRAIN_TILES_URL,
} from '@/config/replay-map';

import { MAP_WORKER } from './map-worker.generated';
import { landRamp, terrariumHeight, tileSpot } from './terrain-heights';

/**
 * What the 3D replay and the 3D view on Record share: the plain dark map with
 * real mountains, land colours, a sky and place names. Runs inside their web
 * pages (replay-map-3d.tsx and live-3d-page.tsx).
 */

/**
 * Mountains and heights get this long. After it the replay starts without
 * them: they come from another server than the map, and only the map is needed.
 */
const TERRAIN_WAIT_MS = 7000;

/** Map settings for both. The app shows the credits itself, over the map. */
export const MAP_BASICS = {
  style: MAP_STYLES.dark,
  maxPitch: 80,
  attributionControl: false,
  fadeDuration: 0,
} as const;

/** Picture points per screen point. A sharper picture than this costs a phone more than it shows. */
export const sharpness = () => Math.min(2, window.devicePixelRatio || 1);

/** Whether this phone's web view can draw the 3D map at all. */
export function canDraw3D(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}

let workerReady = false;
/** See scripts/copy-map-worker.js. */
export function startWorkersFromMemory() {
  if (workerReady) return;
  workerReady = true;
  setWorkerUrl(URL.createObjectURL(new Blob([MAP_WORKER], { type: 'text/javascript' })));
}

/** The land's colours by height, to suit a route with these heights. */
const landColors = (heights: readonly number[]): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['elevation'],
  ...landRamp(
    LAND_COLORS,
    heights.reduce((highest, h) => Math.max(highest, h), 0),
  ),
];

/** Colours the land again, once the heights around are known. */
export function colorLand(map: MapLibreMap, heights: readonly number[]) {
  map.setPaintProperty('land', 'color-relief-color', landColors(heights));
}

/** Adds the mountains and the sky to the plain dark map, and keeps only the names of places. */
export function addMountains(
  map: MapLibreMap,
  { colors, heights }: { colors: { text: string; background: string }; heights: readonly number[] },
) {
  const layers = map.getStyle().layers;
  const tiles: RasterDEMSourceSpecification = {
    type: 'raster-dem',
    tiles: [TERRAIN_TILES_URL],
    encoding: 'terrarium',
    tileSize: 256,
    maxzoom: TERRAIN_MAX_ZOOM,
  };
  // Two sources of the same tiles: MapLibre asks for one each for the ground
  // and the shading, or both look coarse.
  map.addSource('ground', tiles);
  map.addSource('shading', tiles);
  // Under the paths and names, over the map's flat colours.
  const below = layers.find((l) => l.type === 'line' || l.type === 'symbol')?.id;
  map.addLayer(
    {
      id: 'land',
      type: 'color-relief',
      source: 'shading',
      paint: { 'color-relief-color': landColors(heights) },
    },
    below,
  );
  map.addLayer(
    {
      id: 'hills',
      type: 'hillshade',
      source: 'shading',
      paint: {
        'hillshade-exaggeration': HILL_LIGHT.strength,
        'hillshade-shadow-color': HILL_LIGHT.shadow,
        'hillshade-highlight-color': HILL_LIGHT.highlight,
      },
    },
    below,
  );
  map.setTerrain({ source: 'ground', exaggeration: 1 });
  map.setSky({
    'sky-color': SKY.sky,
    'horizon-color': SKY.horizon,
    'fog-color': SKY.fog,
    'fog-ground-blend': 0.75,
    'horizon-fog-blend': 0.6,
    'sky-horizon-blend': 0.8,
  });

  // Only the names of places, readable on the land's colours.
  for (const layer of layers) {
    if (layer.type !== 'symbol') continue;
    if (layer['source-layer'] !== 'place') {
      map.setLayoutProperty(layer.id, 'visibility', 'none');
      continue;
    }
    map.setPaintProperty(layer.id, 'text-color', colors.text);
    map.setPaintProperty(layer.id, 'text-halo-color', colors.background);
    map.setPaintProperty(layer.id, 'text-halo-width', 1.5);
  }
}

/**
 * Calls `onShown` once the first view is drawn and `heights` are in. After
 * TERRAIN_WAIT_MS the plain map is enough.
 */
export function whenShown(
  map: MapLibreMap,
  heights: Promise<unknown>,
  isGone: () => boolean,
  onShown: () => void,
) {
  const startedAt = performance.now();
  let heightsDone = false;
  void heights.then(() => (heightsDone = true));
  const check = () => {
    if (isGone()) return;
    const waitedLong = performance.now() - startedAt > TERRAIN_WAIT_MS;
    const mapThere = waitedLong ? map.isSourceLoaded('openmaptiles') : map.areTilesLoaded();
    if (mapThere && (heightsDone || waitedLong)) onShown();
    else setTimeout(check, 100);
  };
  check();
}

type Tile = { x: number; y: number; zoom: number };

/**
 * Reads the land's real height at a place, or null where the tile has none.
 * Straight from the height tiles, because the map's own answer changes with
 * how far it is zoomed out. Each reader keeps the last tiles it loaded.
 */
export function heightReader(keep = 24) {
  const tiles = new Map<string, Promise<Uint8ClampedArray>>();
  return async ({ lng, lat }: { lng: number; lat: number }, zoom: number) => {
    const { x, y, px, py } = tileSpot(lng, lat, zoom);
    const key = `${zoom}/${x}/${y}`;
    let tile = tiles.get(key);
    if (!tile) {
      tile = tilePixels({ x, y, zoom });
      tiles.set(key, tile);
      // One that didn't load is asked for again next time.
      tile.catch(() => tiles.delete(key));
      if (tiles.size > keep) tiles.delete(tiles.keys().next().value!);
    }
    const pixels = await tile;
    const i = (py * 256 + px) * 4;
    return terrariumHeight(pixels[i], pixels[i + 1], pixels[i + 2]);
  };
}

/** One height tile's pixels, four numbers each. */
export async function tilePixels({ x, y, zoom }: Tile): Promise<Uint8ClampedArray> {
  const url = TERRAIN_TILES_URL.replace('{z}', `${zoom}`)
    .replace('{x}', `${x}`)
    .replace('{y}', `${y}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`No height tile (${response.status})`);
  // As they are: colour correction would change the heights.
  const picture = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(picture, 0, 0);
  picture.close();
  return context.getImageData(0, 0, 256, 256).data;
}

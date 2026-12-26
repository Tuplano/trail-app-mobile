import type { LngLat } from '@maplibre/maplibre-react-native';
import { type GeoJSONSource, Map as MapLibreMap, type MapLibreEvent } from 'maplibre-gl';

import { TERRAIN_MAX_ZOOM } from '@/config/replay-map';
import {
  addMountains,
  colorLand,
  heightReader,
  MAP_BASICS,
  sharpness,
  startWorkersFromMemory,
  tilePixels,
  whenShown,
} from '@/features/replay/map-mountains';
import { highestIn, tileSpot } from '@/features/replay/terrain-heights';
import { drapeBreak } from '@/features/replay/walked-line';

import { type Glide, glideAt, nextGlide } from './glide';
import { isInFront, OPENING, pointsApart, ZOOM_RANGE } from './live-3d-camera';
import type { Live3DColors } from './live-3d-colors';
import { lineOrNothing } from './track-shape';

/**
 * How long the dot takes to its new place, at most. Shorter than on the flat
 * map, where it never stops: every step draws the mountains again, and with a
 * rest in between the phone stays cooler. From up here a step is a point or two.
 */
const MAX_GLIDE_MS = 800;

/** At most 25 steps a second, like the flat map's dot. */
const STEP_MS = 40;

const RECENTER_MS = 800;
/** Back to the hiker after turning or zooming moved the map a little. */
const SETTLE_MS = 250;

/** Parts of the map that didn't load are asked for again after this long. */
const RETRY_MS = 15_000;

/** One tile this far out, about 20 km wide, tells how high the mountains around are. */
const AROUND_ZOOM = 11;

export type Live3DSceneOptions = {
  container: HTMLElement;
  dot: HTMLElement;
  spot: LngLat;
  colors: Live3DColors;
  /** Parts covered by the app's buttons and numbers, in points. */
  covered: { top: number; bottom: number };
  /** The phone asks for less motion: the dot and the camera jump. */
  still: boolean;
  /** The first view is on screen. */
  onReady: () => void;
  /** How high the land is where the hiker is, and whether the mountains could load. */
  onGround: (heightM: number | null, mountains: boolean) => void;
  /** Whether the map follows the hiker: dragging it stops that. */
  onFollowing: (following: boolean) => void;
  /** The 3D view can't be shown. */
  onFail: (why: string) => void;
};

export type Live3DScene = {
  /** The hike's line so far, and where the hiker is. */
  sync: (line: LngLat[], spot: LngLat) => void;
  recenter: () => void;
  remove: () => void;
};

/**
 * The mountains around the hiker: MapLibre GL JS inside the web page of
 * live-3d-page.tsx. Fingers move it. It draws only when something changes.
 */
export function startLive3DScene(options: Live3DSceneOptions): Live3DScene {
  const { container, dot, spot, colors, covered, still } = options;
  const { onReady, onGround, onFollowing, onFail } = options;
  startWorkersFromMemory();

  const map = new MapLibreMap({
    container,
    ...MAP_BASICS,
    ...OPENING,
    ...ZOOM_RANGE,
    center: spot,
    keyboard: false,
    pixelRatio: sharpness(),
  });
  map.setPadding({ ...covered, left: 0, right: 0 });

  let removed = false;
  let ready = false;
  let following = true;
  /** The most fingers in the touch going on; 0 without one. */
  let fingers = 0;

  let glide: Glide = nextGlide(null, { spot, lineAt: null }, [], {
    now: performance.now(),
    still: true,
  });
  let shown = spot;
  let frame = 0;
  let steppedAt = -Infinity;
  let line: LngLat[] = [];

  function drawLine() {
    const source = map.getSource<GeoJSONSource>('track');
    source?.setData(lineOrNothing(line.map(([lng, lat]) => ({ lng, lat }))));
  }

  // While following, two fingers turn and zoom around the hiker in the
  // middle, and otherwise around themselves.
  function setFollowing(next: boolean) {
    following = next;
    map.touchZoomRotate.enable(next ? { around: 'center' } : undefined);
  }
  setFollowing(true);

  /** Keeps the hiker in the middle, unless fingers or a camera flight have the map. */
  function follow(ms = 0) {
    if (!following || fingers > 0 || map.isMoving()) return;
    const { lng, lat } = map.getCenter();
    const off = pointsApart([lng, lat], shown, map.getZoom());
    if (Math.hypot(off.x, off.y) < 0.5) return;
    if (ms > 0 && !still) map.easeTo({ center: shown, duration: ms });
    else map.jumpTo({ center: shown });
  }

  function step() {
    if (removed) return;
    const now = performance.now();
    const there = now >= glide.startedAt + glide.durationMs;
    if (there || now - steppedAt >= STEP_MS) {
      steppedAt = now;
      shown = glideAt(glide, now).spot;
      // Once per update, and only now, so the line never runs ahead of the dot.
      if (there) drawLine();
      follow();
      map.triggerRepaint();
    }
    if (!there) frame = requestAnimationFrame(step);
  }

  const readHeight = heightReader(4);
  let mountains = false;
  let heightM: number | null = null;
  let asked = 0;
  async function measure(at: LngLat) {
    const mine = ++asked;
    let next: number | null = null;
    try {
      next = await readHeight({ lng: at[0], lat: at[1] }, TERRAIN_MAX_ZOOM);
      mountains = true;
    } catch {
      retryLater();
    }
    if (removed || mine !== asked) return;
    heightM = next;
    if (ready) onGround(heightM, mountains);
  }

  let colored = false;
  /** Suits the land's colours to the mountains around; until then high land is all rock. */
  async function colorAround() {
    const { x, y } = tileSpot(spot[0], spot[1], AROUND_ZOOM);
    try {
      const pixels = await tilePixels({ x, y, zoom: AROUND_ZOOM });
      if (removed) return;
      colorLand(map, [highestIn(pixels)]);
      colored = true;
    } catch {
      retryLater();
    }
  }

  // Signal comes and goes on a trail, and MapLibre asks for each tile once.
  const missing = new Map<string, { source: string; tile: { x: number; y: number; z: number } }>();
  let retry: ReturnType<typeof setTimeout> | null = null;
  function retryLater() {
    if (retry !== null || removed) return;
    retry = setTimeout(() => {
      retry = null;
      const tiles = [...missing.values()];
      missing.clear();
      for (const { source, tile } of tiles) map.refreshTiles(source, [tile]);
      if (!colored) void colorAround();
      if (heightM === null) void measure(glide.to[glide.to.length - 1].spot);
    }, RETRY_MS);
  }

  map.on('error', (event) => {
    const { error, sourceId, tile } = event as typeof event & {
      sourceId?: string;
      tile?: { tileID: { canonical: { x: number; y: number; z: number } } };
    };
    if (sourceId && tile) {
      const { x, y, z } = tile.tileID.canonical;
      missing.set(`${sourceId}/${z}/${x}/${y}`, { source: sourceId, tile: { x, y, z } });
      retryLater();
    } else if (!ready && !map.isStyleLoaded() && !map.getSource('track')) {
      onFail(error.message);
    }
  });
  map.getCanvas().addEventListener('webglcontextlost', () => {
    if (!removed) onFail('The graphics were lost');
  });

  // The dot is an element over the map, moved right after each drawn frame,
  // so it never hides behind a hill.
  map.on('render', () => {
    const { lng, lat } = map.getCenter();
    const inFront = isInFront(shown, {
      center: [lng, lat],
      zoom: map.getZoom(),
      pitch: map.getPitch(),
      bearing: map.getBearing(),
      height: container.clientHeight,
    });
    const { x, y } = map.project(shown);
    dot.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    dot.style.opacity = inFront ? '1' : '0';
  });

  // One finger drags the map away from the hiker. Two turn, tilt or zoom it,
  // and also shift it a little, which isn't meant as going somewhere else.
  map.on('drag', (event: MapLibreEvent) => {
    if (!following || !event.originalEvent || fingers > 1) return;
    setFollowing(false);
    onFollowing(false);
  });
  map.on('moveend', () => follow(SETTLE_MS));
  const onTouch = (event: TouchEvent) => {
    fingers = event.touches.length === 0 ? 0 : Math.max(fingers, event.touches.length);
    if (fingers === 0) follow(SETTLE_MS);
  };
  for (const type of ['touchstart', 'touchend', 'touchcancel'] as const) {
    container.addEventListener(type, onTouch, { passive: true });
  }

  map.once('style.load', () => {
    addMountains(map, { colors, heights: [] });
    map.addSource('track', { type: 'geojson', data: lineOrNothing([]) });
    // Keeps the ground from being painted again along with the line.
    map.addLayer(drapeBreak('drape-break'));
    const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
    map.addLayer({
      id: 'track-casing',
      type: 'line',
      source: 'track',
      layout,
      paint: { 'line-color': colors.casing, 'line-opacity': 0.28, 'line-width': 10 },
    });
    map.addLayer({
      id: 'track',
      type: 'line',
      source: 'track',
      layout,
      paint: { 'line-color': colors.line, 'line-width': 3.5 },
    });
    drawLine();

    whenShown(map, Promise.all([colorAround(), measure(spot)]), () => removed, () => {
      ready = true;
      onReady();
      onGround(heightM, mountains);
    });
  });

  return {
    sync(nextLine, nextSpot) {
      line = nextLine;
      const next = nextGlide(glide, { spot: nextSpot, lineAt: null }, [], {
        now: performance.now(),
        still,
      });
      if (next !== glide) {
        glide = { ...next, durationMs: Math.min(next.durationMs, MAX_GLIDE_MS) };
        void measure(nextSpot);
      }
      cancelAnimationFrame(frame);
      step();
    },
    recenter() {
      setFollowing(true);
      onFollowing(true);
      const camera = { center: shown, zoom: OPENING.zoom };
      if (still) map.jumpTo(camera);
      else map.flyTo({ ...camera, duration: RECENTER_MS });
    },
    remove() {
      removed = true;
      cancelAnimationFrame(frame);
      if (retry !== null) clearTimeout(retry);
      map.remove();
    },
  };
}

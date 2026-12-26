import type { LngLat } from '@maplibre/maplibre-react-native';
import { type GeoJSONSource, Map as MapLibreMap, type MapLibreEvent } from 'maplibre-gl';

import { FOLLOW_ZOOM } from '@/config/map';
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
import {
  isInFront,
  OPENING,
  pointsApart,
  to3DZoom,
  toFlatZoom,
  ZOOM_RANGE,
} from './live-3d-camera';
import type { Live3DColors } from './live-3d-colors';
import { latestLook, type MapLook, type MapTarget } from './map-look';
import type { Ground } from './map-switch';
import { lineOrNothing } from './track-shape';

/**
 * How long the dot takes to its new place, at most. Shorter than on the flat
 * map, where it never stops: every step draws the mountains again, and with a
 * rest in between the phone stays cooler. From up here a step is a point or two.
 */
const MAX_GLIDE_MS = 800;

/** At most 25 steps a second, like the flat map's dot. */
const STEP_MS = 40;

const FLIGHT_MS = 800;
/** Back to the hiker after turning or zooming moved the map a little. */
const SETTLE_MS = 250;

/** Parts of the map that didn't load are asked for again after this long. */
const RETRY_MS = 15_000;

/** One tile this far out, about 20 km wide, tells how high the mountains around are. */
const AROUND_ZOOM = 11;

/** A searched place, marked with its name. */
export type Pin = { spot: LngLat; name: string };

export type Live3DSceneOptions = {
  container: HTMLElement;
  /** The elements that mark the hiker and a searched place; the pin's last child holds its name. */
  dot: HTMLElement;
  pin: HTMLElement;
  /** Where it opens. */
  look: MapLook;
  /** Where the hiker is, or null while unknown. */
  spot: LngLat | null;
  colors: Live3DColors;
  /** How much of the lower edge the app covers, in points. */
  bottomInset: number;
  /** The phone asks for less motion: the dot and the camera jump. */
  still: boolean;
  /** The first view is on screen. */
  onReady: () => void;
  onGround: (ground: Ground) => void;
  /** Where it looks now. Dragging it stops it following the hiker. */
  onLook: (look: MapLook) => void;
  /** The 3D map can't be shown. */
  onFail: (why: string) => void;
};

export type Live3DScene = {
  /** The hike's line so far, where the hiker is, and the searched place. */
  sync: (line: LngLat[], spot: LngLat | null, pin: Pin | null) => void;
  /** Back to the hiker, and following them again. */
  recenter: () => void;
  /** Flies to a place, and stops following. Not before it is ready. */
  goTo: (target: MapTarget) => void;
  /** Looks there at once: where the flat map had got to while this one loaded. */
  lookAt: (look: MapLook) => void;
  remove: () => void;
};

/**
 * The mountains around the hiker: MapLibre GL JS inside the web page of
 * live-3d-page.tsx. Fingers move it. It draws only when something changes.
 */
export function startLive3DScene(options: Live3DSceneOptions): Live3DScene {
  const { container, dot, pin, look, spot, colors, bottomInset, still } = options;
  const { onReady, onGround, onLook, onFail } = options;
  startWorkersFromMemory();

  const map = new MapLibreMap({
    container,
    ...MAP_BASICS,
    ...OPENING,
    ...ZOOM_RANGE,
    center: look.center,
    zoom: to3DZoom(look.zoom),
    keyboard: false,
    pixelRatio: sharpness(),
  });
  map.setPadding({ top: 0, bottom: bottomInset, left: 0, right: 0 });

  let removed = false;
  let ready = false;
  let following = look.following;
  /** The most fingers in the touch going on; 0 without one. */
  let fingers = 0;

  let glide: Glide | null = null;
  /** Where the dot is, or null while nobody knows. */
  let shown = spot;
  let pinned: LngLat | null = null;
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
  setFollowing(following);

  let told = look;
  /** Tells the app where the map looks, if that is news. */
  function tell(target?: MapTarget) {
    const { lng, lat } = map.getCenter();
    const now = target ?? { center: [lng, lat], zoom: toFlatZoom(map.getZoom()) };
    const next = latestLook(told, { ...now, following });
    if (next === told) return;
    told = next;
    onLook(next);
  }

  function fly({ center, zoom }: MapTarget) {
    const camera = { center, zoom: to3DZoom(zoom) };
    if (still) map.jumpTo(camera);
    else map.flyTo({ ...camera, duration: FLIGHT_MS });
    void colorAround(center);
  }

  /** Keeps the hiker in the middle, unless fingers or a camera flight have the map. */
  function follow(ms = 0) {
    if (!following || !shown || fingers > 0 || map.isMoving()) return;
    const { lng, lat } = map.getCenter();
    const off = pointsApart([lng, lat], shown, map.getZoom());
    if (Math.hypot(off.x, off.y) < 0.5) return;
    if (ms > 0 && !still) map.easeTo({ center: shown, duration: ms });
    else map.jumpTo({ center: shown });
  }

  function step() {
    if (removed || !glide) return;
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
    if (ready) onGround({ heightM, mountains });
  }

  /** The place whose land still has to be coloured, or null once it is. */
  let toColor: LngLat | null = null;
  /** Suits the land's colours to the mountains around a place; until then high land is all rock. */
  async function colorAround(at: LngLat) {
    toColor = at;
    const { x, y } = tileSpot(at[0], at[1], AROUND_ZOOM);
    try {
      const pixels = await tilePixels({ x, y, zoom: AROUND_ZOOM });
      if (removed || toColor !== at) return;
      colorLand(map, [highestIn(pixels)]);
      toColor = null;
      if (mountains) return;
      mountains = true;
      if (ready) onGround({ heightM, mountains });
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
      if (toColor) void colorAround(toColor);
      if (heightM === null && glide) void measure(glide.to[glide.to.length - 1].spot);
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

  /** Puts an element over its place on the map, or hides it. */
  function place(element: HTMLElement, at: LngLat | null) {
    const { lng, lat } = map.getCenter();
    const inFront =
      at !== null &&
      isInFront(at, {
        center: [lng, lat],
        zoom: map.getZoom(),
        pitch: map.getPitch(),
        bearing: map.getBearing(),
        height: container.clientHeight,
      });
    element.style.opacity = inFront ? '1' : '0';
    if (!inFront) return;
    const { x, y } = map.project(at);
    element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  }

  // The dot and the pin are elements over the map, moved right after each
  // drawn frame, so they never hide behind a hill.
  map.on('render', () => {
    place(pin, pinned);
    place(dot, shown);
  });

  // One finger drags the map away from the hiker. Two turn, tilt or zoom it,
  // and also shift it a little, which isn't meant as going somewhere else.
  map.on('drag', (event: MapLibreEvent) => {
    if (!following || !event.originalEvent || fingers > 1) return;
    setFollowing(false);
    tell();
  });
  map.on('moveend', () => {
    if (removed) return;
    tell();
    follow(SETTLE_MS);
  });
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

    const heights = Promise.all([colorAround(look.center), spot && measure(spot)]);
    whenShown(map, heights, () => removed, () => {
      ready = true;
      onReady();
      onGround({ heightM, mountains });
    });
  });

  return {
    sync(nextLine, nextSpot, nextPin) {
      line = nextLine;
      pinned = nextPin && nextPin.spot;
      pin.lastElementChild!.textContent = nextPin && nextPin.name;
      map.triggerRepaint();
      if (!nextSpot) return;
      const first = shown === null;
      const next = nextGlide(glide, { spot: nextSpot, lineAt: null }, [], {
        now: performance.now(),
        still,
      });
      if (next !== glide) {
        glide = { ...next, durationMs: Math.min(next.durationMs, MAX_GLIDE_MS) };
        void measure(nextSpot);
      }
      // Like the flat map, when it learns where the hiker is.
      if (first && following) {
        map.jumpTo({ center: nextSpot, zoom: to3DZoom(FOLLOW_ZOOM) });
        void colorAround(nextSpot);
      }
      cancelAnimationFrame(frame);
      step();
    },
    recenter() {
      if (!shown) return;
      setFollowing(true);
      const target = { center: shown, zoom: FOLLOW_ZOOM };
      tell(target);
      fly(target);
    },
    goTo(target) {
      if (!ready) return;
      setFollowing(false);
      tell(target);
      fly(target);
    },
    lookAt(next) {
      setFollowing(next.following);
      told = next;
      const center = next.following && shown ? shown : next.center;
      map.jumpTo({ center, zoom: to3DZoom(next.zoom) });
      void colorAround(center);
    },
    remove() {
      removed = true;
      cancelAnimationFrame(frame);
      if (retry !== null) clearTimeout(retry);
      map.remove();
    },
  };
}

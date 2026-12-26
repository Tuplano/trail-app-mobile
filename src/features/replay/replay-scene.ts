import { type GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';

import { TERRAIN_MAX_ZOOM } from '@/config/replay-map';

import {
  addMountains,
  colorLand,
  heightReader,
  MAP_BASICS,
  sharpness,
  startWorkersFromMemory,
  whenShown,
} from './map-mountains';
import { type PlayClock, progressAt } from './play-clock';
import { cameraAt, overviewOf, type View } from './replay-camera';
import type { ReplayColors } from './replay-colors';
import { heightZoom, smoothProfile } from './terrain-heights';
import { momentAt, type Replay, routeLines, spotsAlong, walkedLines } from './timeline';
import { drapeBreak, walkedLine } from './walked-line';

/** How many places along the route get their height from the map. */
const PROFILE_SPOTS = 400;

/** The line behind the dot is redrawn this often; the dot itself on every frame. */
const TRAIL_EVERY_MS = 80;
/**
 * Less often while the camera zooms: then MapLibre paints the ground again
 * along with the line (its pictures are of another zoom), which takes long
 * enough to see the replay stutter.
 */
const TRAIL_EVERY_ZOOMING_MS = 300;

export type SceneOptions = {
  container: HTMLElement;
  dot: HTMLElement;
  replay: Replay;
  colors: ReplayColors;
  view: View;
  turning: boolean;
  /** The first view is on screen. */
  onReady: () => void;
  /** Land heights along the route, when the map has them. */
  onHeights: (profile: number[]) => void;
  /** The 3D view can't be shown. */
  onFail: (why: string) => void;
};

export type Scene = {
  sync: (clock: Pick<PlayClock, 'playing' | 'at'>) => void;
  remove: () => void;
};

/**
 * The 3D replay: MapLibre GL JS with real mountains, inside the web page of
 * replay-map-3d.tsx. It draws what the shared plan (timeline.ts) says and
 * knows nothing else about the hike.
 */
export function startScene(options: SceneOptions): Scene {
  const { container, dot, replay, colors, view, turning, onReady, onHeights, onFail } = options;
  startWorkersFromMemory();

  const overview = overviewOf(replay, view);
  const map = new MapLibreMap({
    container,
    ...MAP_BASICS,
    ...jumpFor(cameraAt(replay, overview, 0, { turning })),
    // The camera follows the hike by itself.
    interactive: false,
    pixelRatio: sharpness(),
  });
  let removed = false;
  let ready = false;

  function jumpFor(camera: ReturnType<typeof cameraAt>) {
    return { ...camera, padding: { top: view.top, bottom: view.bottom, left: 0, right: 0 } };
  }

  let clock: PlayClock = { playing: false, at: 0, since: 0 };
  let frame = 0;
  let trailAt = -Infinity;
  let showWalked: ShowWalked | null = null; // There once the style is.

  function draw(now: number) {
    const progress = progressAt(clock, now);
    const zoomBefore = map.getZoom();
    map.jumpTo(jumpFor(cameraAt(replay, overview, progress, { turning })));
    const every = map.getZoom() === zoomBefore ? TRAIL_EVERY_MS : TRAIL_EVERY_ZOOMING_MS;
    if (showWalked && (!clock.playing || progress >= 1 || now - trailAt > every)) {
      trailAt = now;
      showWalked(progress);
    }
    return progress;
  }

  function tick(now: number) {
    if (removed) return;
    const progress = draw(now);
    if (clock.playing && progress < 1) frame = requestAnimationFrame(tick);
  }

  // The dot is an element over the map, moved right after each drawn frame.
  // As part of the map it would lag behind the camera and hide behind hills.
  map.on('render', () => {
    const moment = momentAt(replay, progressAt(clock, performance.now()));
    const { x, y } = map.project([moment.dot.lng, moment.dot.lat]);
    dot.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    dot.style.opacity = String(moment.dot.opacity);
  });

  map.on('error', ({ error }) => {
    // One tile missing is no reason to stop; no map at all is.
    if (!ready && !map.isStyleLoaded() && !map.getSource('route')) onFail(error.message);
  });
  map.getCanvas().addEventListener('webglcontextlost', () => {
    if (!removed) onFail('The graphics were lost');
  });

  map.once('style.load', () => {
    showWalked = dressMap(map, replay, colors);
    draw(performance.now());
    const heights = routeHeights(replay)
      .then((profile) => {
        if (removed || !profile) return;
        colorLand(map, profile);
        onHeights(profile);
      })
      .catch(() => {}); // Without them the replay only shows fewer numbers.

    whenShown(map, heights, () => removed, () => {
      ready = true;
      onReady();
    });
  });

  return {
    sync({ playing, at }) {
      cancelAnimationFrame(frame);
      clock = { playing, at, since: performance.now() };
      frame = requestAnimationFrame(tick);
    },
    remove() {
      removed = true;
      cancelAnimationFrame(frame);
      map.remove();
    },
  };
}

const asLines = (lines: [number, number][][]): GeoJSON.Feature<GeoJSON.MultiLineString> => ({
  type: 'Feature',
  properties: {},
  geometry: { type: 'MultiLineString', coordinates: lines },
});

/** Draws the line behind the dot up to `progress`. */
type ShowWalked = (progress: number) => void;

/** Adds the mountains, the sky and the route to the plain dark map. */
function dressMap(map: MapLibreMap, replay: Replay, colors: ReplayColors): ShowWalked {
  addMountains(map, { colors, heights: replay.points.map((p) => p.heightM ?? 0) });

  const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
  map.addSource('route', { type: 'geojson', data: asLines(routeLines(replay)) });
  map.addLayer(drapeBreak('drape-break'));
  map.addLayer({
    id: 'route',
    type: 'line',
    source: 'route',
    layout,
    paint: { 'line-color': colors.ahead, 'line-opacity': 0.6, 'line-width': 3 },
  });
  return addWalkedLine(map, replay, colors);
}

const WALKED_WIDTH = 6;

/**
 * The line behind the dot, from walked-line.ts. Should that not work on this
 * phone, it is an ordinary map line: slower on terrain, but the replay plays.
 */
function addWalkedLine(map: MapLibreMap, replay: Replay, colors: ReplayColors): ShowWalked {
  const id = 'walked';
  try {
    const line = walkedLine({
      id,
      points: replay.points,
      color: colors.walked,
      width: WALKED_WIDTH,
    });
    map.addLayer(line);
    if (line.failure) throw new Error(line.failure);
    // MapLibre reports a layer it refuses as an event, without throwing.
    if (!map.getLayer(id)) throw new Error('The map refused the layer');
    return (progress) => line.show(progress, map.getZoom());
  } catch (error) {
    console.warn('The replay draws its line the slower way:', error);
    if (map.getLayer(id)) map.removeLayer(id);
  }

  map.addSource(id, { type: 'geojson', data: asLines([]) });
  map.addLayer({
    id,
    type: 'line',
    source: id,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': colors.walked, 'line-width': WALKED_WIDTH },
  });
  const source = map.getSource<GeoJSONSource>(id)!;
  return (progress) =>
    void source.setData(asLines(walkedLines(replay, momentAt(replay, progress))));
}

/** The land's height at equal steps along the route, or null when parts are missing. */
async function routeHeights(replay: Replay): Promise<number[] | null> {
  if (replay.points[0].heightM !== null) return null; // The hike has its own.
  const spots = spotsAlong(replay, PROFILE_SPOTS);
  const zoom = heightZoom(spots, TERRAIN_MAX_ZOOM);
  const read = heightReader();
  const heights = await Promise.all(spots.map((spot) => read(spot, zoom)));
  return heights.some((h) => h === null) ? null : smoothProfile(heights as number[]);
}

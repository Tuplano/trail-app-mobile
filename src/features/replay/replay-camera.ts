import { clamp01, mix, momentAt, type Replay } from './timeline';

export type View = {
  width: number;
  height: number;
  /** Parts covered by the title and the controls, in points. */
  top: number;
  bottom: number;
};

export type CameraSpot = {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
};

export type Overview = { center: [number, number]; zoom: number };

/** MapLibre's world is 512 points wide at zoom 0, whatever the map's tiles are. */
const WORLD_M = 40_075_016;
const WORLD_POINTS = 512;

/** The preview's look: a slow turn of 230 degrees over the whole replay. */
const BEARING_START = -150;
const BEARING_TURN = 230;
const PITCH_FOLLOW = 66;
const PITCH_OVERVIEW = 60;

/** The camera looks at the average of this much of the replay on either side, so it glides. */
const GLIDE = 0.035;
const GLIDE_STEPS = 8;

const METERS_PER_DEGREE = 111_195;

/** Where the camera stands to see the whole route, however it is turned. */
export function overviewOf({ points }: Replay, view: View): Overview {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { lng, lat } of points) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  const lat = (south + north) / 2;
  const squeeze = Math.cos((lat * Math.PI) / 180);
  // At least 300 m, so a very short walk still shows its surroundings.
  const acrossM = Math.max(
    300,
    Math.hypot((east - west) * squeeze, north - south) * METERS_PER_DEGREE,
  );
  const room = Math.min(view.width, view.height - view.top - view.bottom) * 0.85;
  const zoom = Math.log2((WORLD_M * squeeze * room) / (WORLD_POINTS * acrossM));
  return { center: [(west + east) / 2, lat], zoom: Math.max(3, Math.min(16, zoom)) };
}

/**
 * How close the camera follows. A long hike passes quicker in the same 30
 * seconds, so it is seen from further away; that keeps the ground from racing by.
 */
export function followZoom({ points }: Replay): number {
  const km = points[points.length - 1].alongM / 1000;
  return Math.max(11.5, Math.min(16, 14.9 - 0.8 * Math.log2(km / 5.6)));
}

const ease = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};

/**
 * The camera at `progress`: down from the overview, along with the dot, and
 * back up. With `turning` off (the phone asks for less motion) it keeps facing north.
 */
export function cameraAt(
  replay: Replay,
  overview: Overview,
  progress: number,
  { turning = true, tilted = true }: { turning?: boolean; tilted?: boolean } = {},
): CameraSpot {
  const far = clamp01(1 - ease(progress / 0.14) + ease((progress - 0.86) / 0.12));
  let [lng, lat] = [0, 0];
  for (let i = -GLIDE_STEPS; i <= GLIDE_STEPS; i++) {
    const { focus } = momentAt(replay, progress + (i / GLIDE_STEPS) * GLIDE);
    lng += focus.lng / (2 * GLIDE_STEPS + 1);
    lat += focus.lat / (2 * GLIDE_STEPS + 1);
  }
  // Never closer in the overview than while following.
  const close = Math.max(followZoom(replay), overview.zoom);
  return {
    center: [mix(lng, overview.center[0], far), mix(lat, overview.center[1], far)],
    zoom: mix(close, overview.zoom, far),
    bearing: turning ? BEARING_START + BEARING_TURN * progress : 0,
    pitch: tilted ? mix(PITCH_FOLLOW, PITCH_OVERVIEW, far) : 0,
  };
}

import { ellipsoidDistance } from '@/tracking/geo/distance';
import { BAROMETER_STEP_M } from '@/tracking/geo/elevation';
import { MAX_SPEED_MPS } from '@/tracking/geo/filter';
import { MIN_MOVING_SPEED_MPS } from '@/tracking/geo/moving';
import { STOP_MIN_S } from '@/tracking/geo/stops';

/** How long a replay lasts, whatever the hike's length. */
export const REPLAY_MS = 30_000;

/**
 * The part of the replay in which the dot walks. Before it the camera comes
 * down from the overview, after it it goes back up.
 */
export const WALK_START = 0.08;
export const WALK_END = 0.86;
const WALK_MS = REPLAY_MS * (WALK_END - WALK_START);

/** The longest a break lasts in the replay. */
export const BREAK_MS = 1000;
/** How long the camera takes to cross a hidden stretch. */
export const GAP_MS = 1000;
/** Breaks and hidden stretches together never take more of the walk than this. */
const MAX_PAUSE_SHARE = 0.25;

/** More points than this can't be told apart on a phone's map. */
export const MAX_POINTS = 1500;
/** Between two kept points at most this much of the replay passes, so a change of pace survives. */
const MAX_STEP = 1 / 400;

/** One spot of a route. Time (epoch ms) and altitude only when known. */
export type Spot = {
  lng: number;
  lat: number;
  time?: number | null;
  altitudeM?: number | null;
};

/** A hike's own saved numbers; null when unknown. */
export type Totals = {
  distanceM: number | null;
  climbM: number | null;
  movingTimeS: number | null;
};

export type ReplayPoint = {
  /** Can pass 180 (or -180) for a route that crosses that line, so it stays one line. */
  lng: number;
  lat: number;
  /** Which piece of the route it is on. */
  piece: number;
  /** When the dot is here, from 0 to 1. */
  at: number;
  /** How far along the drawn route this is, in meters. */
  alongM: number;
  /** The hike's numbers up to here; null when unknown. */
  distanceM: number | null;
  movingS: number | null;
  heightM: number | null;
  climbM: number | null;
};

/** Everything the replay needs, as plain data so the web page can take it. */
export type Replay = {
  points: ReplayPoint[];
  /** The climb the running number must end on. */
  totalClimbM: number | null;
};

/** What the replay shows at one moment. */
export type Moment = Pick<ReplayPoint, 'distanceM' | 'movingS' | 'heightM' | 'climbM'> & {
  /** Where the dot is, and how visible: it fades out over a hidden stretch. */
  dot: { lng: number; lat: number; opacity: number };
  /** Where the camera looks: like the dot, but it also crosses hidden stretches. */
  focus: { lng: number; lat: number };
  /** The last point passed. */
  index: number;
};

/**
 * Plans a replay: when the dot is where, and what the numbers say there.
 *
 * `pieces` are the parts of the route in walking order. Nothing is ever drawn
 * between two of them. With `timed`, the dot keeps the hiker's real pace,
 * with long breaks cut short; only for your own hike. Without it (or without
 * usable times) the speed is steady and any times are ignored, so someone
 * else's replay gives away nothing about when they walked or rested.
 *
 * Null when there's nothing to walk along.
 */
export function buildReplay(
  pieces: readonly (readonly Spot[])[],
  { timed, totals }: { timed: boolean; totals: Totals },
): Replay | null {
  const route = usablePieces(pieces);
  if (route.length === 0) return null;
  const spots = route.flat();
  const pieceOf = route.flatMap((piece, i) => piece.map(() => i));

  // Leg i goes from spot i-1 to spot i. A step between two pieces has no length.
  const isGap = spots.map((_, i) => i > 0 && pieceOf[i] !== pieceOf[i - 1]);
  const legM = spots.map((spot, i) =>
    i === 0 || isGap[i] ? 0 : ellipsoidDistance(spots[i - 1], spot),
  );
  const alongM = runningSum(legM);
  const lengthM = alongM[alongM.length - 1];
  const times = timed ? completeTimes(spots, alongM) : null;
  const schedule = planTime({ legM, isGap, times });
  const movingS = runningSum(schedule.movingS);
  const movingTotal = movingS[movingS.length - 1];
  const heights = completeHeights(spots, alongM);
  const points = spots.map((spot, i): ReplayPoint => ({
    lng: spot.lng,
    lat: spot.lat,
    piece: pieceOf[i],
    at: schedule.at[i],
    alongM: alongM[i],
    distanceM: scaled(alongM[i], lengthM, totals.distanceM),
    movingS: movingTotal > 0 ? scaled(movingS[i], movingTotal, totals.movingTimeS) : null,
    heightM: heights?.[i] ?? null,
    climbM: null,
  }));
  return {
    points: thin(withClimb(points, totals.climbM), schedule.isBreak),
    totalClimbM: totals.climbM,
  };
}

/**
 * The replay with heights from the map, for a route without its own.
 * `profile` has heights at equal steps along the route, first to last. Heights
 * the hike already has are kept: they are what its numbers came from.
 */
export function withHeights(replay: Replay, profile: readonly number[]): Replay {
  const { points, totalClimbM } = replay;
  if (profile.length < 2 || points.some((p) => p.heightM !== null)) return replay;
  const lengthM = points[points.length - 1].alongM;
  const heightAt = (alongM: number) => {
    const x = (alongM / lengthM) * (profile.length - 1);
    const i = Math.min(profile.length - 2, Math.floor(x));
    return mix(profile[i], profile[i + 1], x - i);
  };
  const withHeight = points.map((p) => ({ ...p, heightM: heightAt(p.alongM) }));
  return { points: withClimb(withHeight, totalClimbM), totalClimbM };
}

/** `count` spots at equal steps along the route, first to last, to look heights up at. */
export function spotsAlong(replay: Replay, count: number): { lng: number; lat: number }[] {
  const { points } = replay;
  const lengthM = points[points.length - 1].alongM;
  const spots: { lng: number; lat: number }[] = [];
  let i = 0;
  for (let n = 0; n < count; n++) {
    const target = (lengthM * n) / (count - 1);
    while (i < points.length - 2 && points[i + 1].alongM < target) i++;
    const [a, b] = [points[i], points[i + 1]];
    const k = b.alongM > a.alongM ? clamp01((target - a.alongM) / (b.alongM - a.alongM)) : 0;
    spots.push({ lng: mix(a.lng, b.lng, k), lat: mix(a.lat, b.lat, k) });
  }
  return spots;
}

/** What the replay shows at `progress`, from 0 to 1. */
export function momentAt({ points }: Replay, progress: number): Moment {
  const index = lastPassed(points, progress);
  const a = points[index];
  const b = points[index + 1];
  if (!b || progress <= a.at) return stillAt(a, index);

  const k = b.at > a.at ? (progress - a.at) / (b.at - a.at) : 1;
  const focus = { lng: mix(a.lng, b.lng, k), lat: mix(a.lat, b.lat, k) };
  if (a.piece !== b.piece) {
    // Hidden: the dot fades where it was, and comes back where the route goes on.
    const from = k < 0.5 ? a : b;
    const opacity = Math.max(0, 1 - (k < 0.5 ? k : 1 - k) / 0.3);
    return {
      ...stillAt(from, index),
      dot: { lng: from.lng, lat: from.lat, opacity },
      focus,
    };
  }
  return {
    distanceM: mixKnown(a.distanceM, b.distanceM, k),
    movingS: mixKnown(a.movingS, b.movingS, k),
    heightM: mixKnown(a.heightM, b.heightM, k),
    climbM: mixKnown(a.climbM, b.climbM, k),
    dot: { ...focus, opacity: 1 },
    focus,
    index,
  };
}

/** The route's pieces as lines of [longitude, latitude], for a map to draw. */
export function routeLines({ points }: Replay): [number, number][][] {
  const lines: [number, number][][] = [];
  points.forEach((p, i) => {
    if (i === 0 || p.piece !== points[i - 1].piece) lines.push([]);
    lines[lines.length - 1].push([p.lng, p.lat]);
  });
  return lines;
}

/** The part already walked at this moment, as lines like routeLines. */
export function walkedLines(replay: Replay, moment: Moment): [number, number][][] {
  const passed = routeLines({ ...replay, points: replay.points.slice(0, moment.index + 1) });
  const next = replay.points[moment.index + 1];
  const last = passed[passed.length - 1];
  if (next && next.piece === replay.points[moment.index].piece) {
    last.push([moment.dot.lng, moment.dot.lat]);
  }
  // A line needs two points.
  return passed.filter((line) => line.length > 1);
}

// ---- the plan ----

/** The pieces with real positions and some length, as one unbroken range of longitudes. */
function usablePieces(pieces: readonly (readonly Spot[])[]): Spot[][] {
  let previous: number | null = null;
  return pieces
    .map((piece) =>
      piece.filter((s) => Number.isFinite(s.lng) && Number.isFinite(s.lat) && Math.abs(s.lat) <= 90),
    )
    .filter((piece) => piece.some((s) => s.lng !== piece[0].lng || s.lat !== piece[0].lat))
    .map((piece) =>
      piece.map((spot) => {
        // From 179.9 to -179.9 is a small step east, not one around the world.
        const lng: number =
          previous === null ? spot.lng : spot.lng - 360 * Math.round((spot.lng - previous) / 360);
        previous = lng;
        return { ...spot, lng };
      }),
    );
}

/**
 * A time for every spot, never going back. Missing ones, and ones earlier
 * than a spot before, are filled in by distance between their neighbours.
 * Null when there aren't two different times to go by.
 */
function completeTimes(spots: readonly Spot[], alongM: readonly number[]): number[] | null {
  let latest = -Infinity;
  const known = spots.map(({ time }) => {
    if (time == null || !Number.isFinite(time) || time < latest) return null;
    latest = time;
    return time;
  });
  const times = fillIn(known, alongM);
  return times && times[times.length - 1] > times[0] ? times : null;
}

/** A height for every spot, filled in like the times. Null when fewer than two are known. */
function completeHeights(spots: readonly Spot[], alongM: readonly number[]): number[] | null {
  return fillIn(
    spots.map(({ altitudeM }) =>
      altitudeM == null || !Number.isFinite(altitudeM) ? null : altitudeM,
    ),
    alongM,
  );
}

function fillIn(values: readonly (number | null)[], alongM: readonly number[]): number[] | null {
  const known = values.flatMap((value, i) => (value === null ? [] : [i]));
  if (known.length < 2) return null;
  let next = 0; // the first known one at or after i
  return values.map((value, i) => {
    while (next < known.length - 1 && known[next] < i) next++;
    if (value !== null) return value;
    const after = known[next];
    const before = after < i || next === 0 ? after : known[next - 1];
    const [from, to] = [values[before]!, values[after]!];
    const span = alongM[after] - alongM[before];
    return span > 0 ? mix(from, to, clamp01((alongM[i] - alongM[before]) / span)) : from;
  });
}

/** When the dot reaches each spot, which legs are breaks, and the time spent moving on each. */
function planTime({
  legM,
  isGap,
  times,
}: {
  legM: readonly number[];
  isGap: readonly boolean[];
  times: readonly number[] | null;
}): { at: number[]; isBreak: boolean[]; movingS: number[] } {
  const lastedS = legM.map((_, i) => (times && i > 0 ? (times[i] - times[i - 1]) / 1000 : 0));
  // Standing still or paused, by the same measures the hike's numbers use.
  const slow = legM.map((m, i) => m < lastedS[i] * MIN_MOVING_SPEED_MPS);
  const isBreak = slow.map((s, i) => s && !isGap[i] && lastedS[i] >= STOP_MIN_S);

  // Each walked leg's weight: its time, or its length at a steady speed. No
  // faster than a person can go, for points with the same time.
  const walked = legM.map((m, i) => {
    if (isGap[i] || isBreak[i]) return 0;
    return times ? Math.max(lastedS[i], m / MAX_SPEED_MPS) : m;
  });
  const walkedTotal = sum(walked);
  // So slow all the way that it looks like one long rest: no pace to go by.
  if (times && walkedTotal === 0) return planTime({ legM, isGap, times: null });

  const pauses = legM.map((_, i) => {
    if (isGap[i]) return GAP_MS;
    if (!isBreak[i]) return 0;
    return Math.min(BREAK_MS, (lastedS[i] / walkedTotal) * WALK_MS);
  });
  const pausesTotal = sum(pauses);
  const pausesMs = Math.min(pausesTotal, WALK_MS * MAX_PAUSE_SHARE);
  const pauseScale = pausesTotal > 0 ? pausesMs / pausesTotal : 0;

  const steps = legM.map(
    (_, i) =>
      pauses[i] * pauseScale + (walked[i] / walkedTotal) * (WALK_MS - pausesMs),
  );
  const passed = runningSum(steps);
  const total = passed[passed.length - 1];
  return {
    // Divided by its own total, so the last spot is at the walk's end exactly.
    at: passed.map((ms) => WALK_START + (ms / total) * (WALK_END - WALK_START)),
    isBreak,
    movingS: lastedS.map((s, i) => (slow[i] || isGap[i] ? 0 : s)),
  };
}

/**
 * Fills in the climb so far, from the heights, ending on the hike's own
 * number. Left out when either is missing.
 */
function withClimb(points: ReplayPoint[], totalM: number | null): ReplayPoint[] {
  if (totalM === null || points.some((p) => p.heightM === null)) return points;
  let gained = 0;
  let from = points[0].heightM!;
  const climbs = points.map(({ heightM }) => {
    const change = heightM! - from;
    // Wobble smaller than this isn't climbing (see tracking/geo/elevation).
    if (Math.abs(change) >= BAROMETER_STEP_M) {
      gained += Math.max(0, change);
      from = heightM!;
    }
    return gained;
  });
  const lengthM = points[points.length - 1].alongM;
  return points.map((p, i) => ({
    ...p,
    climbM:
      gained > 0
        ? scaled(climbs[i], gained, totalM)
        : // These heights show no climb, but the hike's number does: spread it out.
          scaled(p.alongM, lengthM, totalM),
  }));
}

// ---- fewer points ----

/**
 * At most about MAX_POINTS points with the same shape and timing: the ends
 * of pieces and breaks stay, then whatever moves the line by more than a
 * tolerance, which grows until few enough are left.
 */
function thin(points: ReplayPoint[], isBreak: readonly boolean[]): ReplayPoint[] {
  if (points.length <= MAX_POINTS) return points;
  const anchors: number[] = [];
  let lastAt = -1;
  points.forEach((p, i) => {
    const next = points[i + 1];
    const pieceEnd = !next || next.piece !== p.piece || i === 0 || points[i - 1].piece !== p.piece;
    // Kept just before the step gets too long, not just after.
    const due = next !== undefined && next.at - lastAt > MAX_STEP;
    if (pieceEnd || due || isBreak[i] || isBreak[i + 1]) {
      anchors.push(i);
      lastAt = p.at;
    }
  });
  let kept = points;
  for (let toleranceM = 1; kept.length > MAX_POINTS && toleranceM < 2000; toleranceM *= 2) {
    kept = shapePoints(points, anchors, toleranceM);
  }
  return kept;
}

/** The anchors, and between each two the points further than `toleranceM` from the straight line. */
function shapePoints(
  points: readonly ReplayPoint[],
  anchors: readonly number[],
  toleranceM: number,
): ReplayPoint[] {
  const keep = new Set(anchors);
  const spans = anchors.slice(1).map((to, i) => [anchors[i], to]);
  while (spans.length > 0) {
    const [from, to] = spans.pop()!;
    if (points[from].piece !== points[to].piece) continue;
    let far = -1;
    let farM = toleranceM;
    for (let i = from + 1; i < to; i++) {
      const m = offLineM(points[i], points[from], points[to]);
      if (m > farM) [far, farM] = [i, m];
    }
    if (far === -1) continue;
    keep.add(far);
    spans.push([from, far], [far, to]);
  }
  return points.filter((_, i) => keep.has(i));
}

const METERS_PER_DEGREE = 111_195;

/** How far a point is from the straight line between two others, in meters. */
function offLineM(p: ReplayPoint, a: ReplayPoint, b: ReplayPoint): number {
  const squeeze = Math.cos((a.lat * Math.PI) / 180);
  const [px, py] = [(p.lng - a.lng) * squeeze, p.lat - a.lat];
  const [bx, by] = [(b.lng - a.lng) * squeeze, b.lat - a.lat];
  const length2 = bx * bx + by * by;
  const k = length2 > 0 ? clamp01((px * bx + py * by) / length2) : 0;
  return Math.hypot(px - bx * k, py - by * k) * METERS_PER_DEGREE;
}

// ---- small helpers ----

/** The last point reached at `progress` (the first one before the walk starts). */
function lastPassed(points: readonly ReplayPoint[], progress: number): number {
  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (points[middle].at <= progress) low = middle;
    else high = middle - 1;
  }
  return low;
}

function stillAt(p: ReplayPoint, index: number): Moment {
  const { lng, lat, distanceM, movingS, heightM, climbM } = p;
  return {
    distanceM,
    movingS,
    heightM,
    climbM,
    dot: { lng, lat, opacity: 1 },
    focus: { lng, lat },
    index,
  };
}

/** `part` of `whole`, as the same share of the saved total. The end is the total exactly. */
function scaled(part: number, whole: number, total: number | null): number | null {
  if (total === null) return null;
  if (part >= whole) return total;
  return total * (part / whole);
}

export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mixKnown = (a: number | null, b: number | null, k: number) =>
  a === null || b === null ? null : mix(a, b, k);
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const sum = (values: readonly number[]) => values.reduce((total, v) => total + v, 0);
function runningSum(values: readonly number[]): number[] {
  let total = 0;
  return values.map((v) => (total += v));
}

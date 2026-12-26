import { haversineDistance } from './geo/distance';
import { type GpsFix, MAX_ACCURACY_M } from './geo/filter';
import { computeHikeStats, type HikeFix } from './geo/hike-stats';
import type { LatLng } from './geo/types';

/**
 * Tells a ride (tricycle, jeepney, car) from hiking, by speed. A hike that
 * averages more than 15 km/h over 5 minutes earns nothing on the server, and
 * the server joins all points it gets, so a ride at the start or end is best
 * left out before the hike is uploaded.
 *
 * Works on the saved fixes themselves and not on the measured path: the
 * shared rules drop everything above 36 km/h as impossible for a hiker, which
 * is exactly how a car looks.
 */

/** 15 km/h, the server's limit for a hike (anti-cheat.ts in the API). */
const RIDE_SPEED_MPS = 15 / 3.6;

// ---- Speeds that GPS errors can't fake ------------------------------------

/** Fixes this close in time are looked at together to find the odd one out. */
const NEIGHBOR_MS = 7_000;

/** The way from one good fix to the next. */
type Step = { from: LatLng; to: LatLng; seconds: number; meters: number; speedMps: number };

/** Whether a fix is sure enough of its place. Unknown (null, or -1 on iOS) counts as fine. */
const isUsable = ({ accuracyM }: GpsFix) => accuracyM == null || accuracyM <= MAX_ACCURACY_M;

/**
 * Each fix's position as the middle one of itself and its neighbors, the same
 * number on both sides. A spike disappears; steady movement and a real change
 * of speed stay where they are, which averaging would smear out.
 */
function steadyPositions(fixes: readonly GpsFix[]): LatLng[] {
  return fixes.map((fix, i) => {
    let reach = 0;
    while (i - reach - 1 >= 0 && i + reach + 1 < fixes.length) {
      const near =
        fix.recordedAt - fixes[i - reach - 1].recordedAt <= NEIGHBOR_MS &&
        fixes[i + reach + 1].recordedAt - fix.recordedAt <= NEIGHBOR_MS;
      // Always one on each side, so a lone spike during a rest goes too.
      if (reach > 0 && !near) break;
      reach++;
    }
    if (reach === 0) return fix;
    const group = fixes.slice(i - reach, i + reach + 1);
    return { lat: middle(group.map((f) => f.lat)), lng: middle(group.map((f) => f.lng)) };
  });
}

/** The middle value of an odd number of values. */
const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];

function stepsOf(fixes: readonly GpsFix[]): Step[] {
  const positions = steadyPositions(fixes);
  return positions.slice(1).map((to, i) => {
    // Never negative: a clock set back counts as no time passing.
    const seconds = Math.max((fixes[i + 1].recordedAt - fixes[i].recordedAt) / 1000, 0);
    const from = positions[i];
    const meters = haversineDistance(from, to);
    return { from, to, seconds, meters, speedMps: meters / Math.max(seconds, 1) };
  });
}

/** A ride leads somewhere: half of what 15 km/h covers in two minutes, in meters. */
const MIN_REACH_M = 250;

/** Whether these steps get away from where they began. GPS that hops back and forth doesn't. */
const leadSomewhere = (steps: readonly Step[]) =>
  steps.some((step) => haversineDistance(steps[0].from, step.to) >= MIN_REACH_M);

// ---- While recording ------------------------------------------------------

/** How far back the live check looks. Longer than a downhill sprint, short enough to be useful. */
const WINDOW_MS = 120_000;
/** Nobody knows what happened in a longer gap (a pause, a tunnel), so it proves no ride. */
const MAX_GAP_S = 30;
/** The fastest part of the window, by time, counts no faster than the rest: that's where jumps are. */
const TRUSTED_SHARE = 0.85;
/** At least this much of the window must itself be faster than a hiker. */
const MIN_FAST_SHARE = 0.4;

/**
 * Whether the latest two minutes were spent in a vehicle: faster than 15 km/h
 * on average, short stops in traffic included. `fixes` are the newest saved
 * ones in order, as the GPS gave them; older ones than needed are ignored.
 * When in doubt (little data, gaps, jumps) it says no.
 */
export function inVehicle(fixes: readonly GpsFix[]): boolean {
  const usable = fixes.filter(isUsable);
  const end = usable.at(-1)?.recordedAt ?? 0;
  const start = usable.findLastIndex((fix) => fix.recordedAt <= end - WINDOW_MS);
  if (start < 0) return false; // not two minutes of data yet

  const steps = stepsOf(usable.slice(start)).map((step) =>
    step.seconds > MAX_GAP_S ? { ...step, speedMps: 0 } : step,
  );
  const total = sum(steps, (s) => s.seconds);
  const share = (which: (s: Step) => boolean) =>
    sum(steps.filter(which), (s) => s.seconds) / total;

  const top = trustedTopSpeed(steps, total);
  const average = sum(steps, (s) => Math.min(s.speedMps, top) * s.seconds) / total;
  return (
    average > RIDE_SPEED_MPS &&
    share((s) => s.speedMps > RIDE_SPEED_MPS) >= MIN_FAST_SHARE &&
    leadSomewhere(steps)
  );
}

/** The speed that TRUSTED_SHARE of the time was spent at or below. */
function trustedTopSpeed(steps: readonly Step[], totalS: number): number {
  let seconds = 0;
  for (const step of [...steps].sort((a, b) => a.speedMps - b.speedMps)) {
    seconds += step.seconds;
    if (seconds >= totalS * TRUSTED_SHARE) return step.speedMps;
  }
  return 0;
}

const sum = <T>(items: readonly T[], value: (item: T) => number) =>
  items.reduce((total, item) => total + value(item), 0);

// ---- After Finish ---------------------------------------------------------

/** A part of a track, from one fix to another (indexes). Neighboring parts share a fix. */
export type Stretch = { kind: 'ride' | 'foot'; from: number; to: number };

/*
 * How the track is split: every second gets a penalty for not fitting the
 * part it's in, and so does every change between parts. The split with the
 * lowest total wins. So one odd second never makes a ride, a stop in traffic
 * stays part of the ride, and the change lands where the speed changed.
 */

/** Penalty per second for each m/s above (on foot) or below (in a ride) 15 km/h. */
const MISFIT_PER_MPS = 0.5;
/** The most a second on foot can cost. A jump can't cost more than a car. */
const MAX_FOOT_MISFIT = 1;
/** The most a slow second in a ride can cost. Low, because vehicles do stop. */
const MAX_RIDE_MISFIT = 0.4;
/**
 * Getting in and getting out each cost this. So a ride needs about 90 s at
 * 23 km/h or more (longer when slower; a one-minute sprint is never one),
 * and a stop in traffic is a part of its own only after almost 4 minutes.
 */
const CHANGE_COST = 45;

/**
 * Splits a finished track into rides and parts on foot, in order, together
 * covering every fix. Standing still counts as on foot, unless it's a stop
 * in the middle of a ride.
 */
export function findRides(points: readonly GpsFix[]): Stretch[] {
  return split(points).stretches;
}

function split(points: readonly GpsFix[]): { stretches: Stretch[]; along: number[] } {
  if (points.length === 0) return { stretches: [], along: [] };
  // The places of the usable fixes; the steps run between them.
  const usable = points.flatMap((point, i) => (isUsable(point) ? [i] : []));
  const steps = stepsOf(usable.map((i) => points[i]));
  const riding = labelSteps(steps);

  const stretches: Stretch[] = [];
  riding.forEach((ride, i) => {
    const kind = ride ? 'ride' : 'foot';
    const last = stretches.at(-1);
    if (last?.kind === kind) last.to = usable[i + 1];
    else stretches.push({ kind, from: usable[i], to: usable[i + 1] });
  });
  if (stretches.length === 0) stretches.push({ kind: 'foot', from: 0, to: 0 });
  // Unusable fixes at the very start or end go with what's next to them.
  stretches[0].from = 0;
  stretches[stretches.length - 1].to = points.length - 1;

  // How far along the track each fix is, in meters.
  const along: number[] = new Array(points.length).fill(0);
  let meters = 0;
  let next = 0;
  for (let i = 0; i < points.length; i++) {
    if (i === usable[next]) {
      if (next > 0) meters += steps[next - 1].meters;
      next++;
    }
    along[i] = meters;
  }
  return { stretches, along };
}

/** For each step whether it belongs to a ride: the cheapest split (the Viterbi algorithm). */
function labelSteps(steps: readonly Step[]): boolean[] {
  // The lowest total so far when the latest step is on foot, or in a ride.
  // Beginning or ending in a ride costs a change too: also at the edges a
  // sprint is no ride.
  let foot = 0;
  let ride = CHANGE_COST;
  /** Whether the step before was in a ride, if this one is on foot / in a ride. */
  const before = steps.map(({ seconds, speedMps }) => {
    const over = (speedMps - RIDE_SPEED_MPS) * MISFIT_PER_MPS;
    const footFromRide = ride + CHANGE_COST < foot;
    const rideFromRide = ride <= foot + CHANGE_COST;
    const nextFoot = footFromRide ? ride + CHANGE_COST : foot;
    const nextRide = rideFromRide ? ride : foot + CHANGE_COST;
    foot = nextFoot + seconds * clamp(over, MAX_FOOT_MISFIT);
    ride = nextRide + seconds * clamp(-over, MAX_RIDE_MISFIT);
    return { foot: footFromRide, ride: rideFromRide };
  });

  // Back from the end, following the choices that led to the lowest total.
  const riding: boolean[] = new Array(steps.length);
  let inRide = ride + CHANGE_COST < foot;
  for (let i = steps.length - 1; i >= 0; i--) {
    riding[i] = inRide;
    inRide = inRide ? before[i].ride : before[i].foot;
  }

  // Resting where the GPS keeps hopping looks fast, but stays in one place.
  for (let start = 0; start < riding.length; ) {
    let end = start;
    while (end < riding.length && riding[end] === riding[start]) end++;
    if (riding[start] && !leadSomewhere(steps.slice(start, end))) riding.fill(false, start, end);
    start = end;
  }
  return riding;
}

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

/**
 * What the Finish panel says about rides in the hike.
 * - 'trim': leaving out the start and/or the end leaves one real walk: the
 *   fixes `from` to `to` (indexes, inclusive). `startM` and `endM` are how far
 *   the parts left out go; 0 when nothing is cut there.
 * - 'middle': a ride between real walks. It can't be left out, because the
 *   server would join the walks with a straight line.
 * - 'all': no real walk in it.
 */
export type RideOffer =
  | { kind: 'trim'; from: number; to: number; startM: number; endM: number }
  | { kind: 'middle' }
  | { kind: 'all' };

/** A walk shorter than this isn't worth keeping on its own. */
const MIN_WALK_M = 200;
const MIN_WALK_POINTS = 5;
/** Walks left out with the rides (from one tricycle to the next) may add up to this much. */
const MAX_DROPPED_WALK_M = 500;
const MAX_DROPPED_WALK_S = 10 * 60;
/**
 * Cut this much into the walk: stepping off, the GPS still catches up with
 * the vehicle, and a few fast fixes left are worse than a few steps lost.
 */
const CUT_MARGIN_MS = 10_000;

/**
 * Decides what to offer for a finished hike's stored points, or null when
 * there's no ride in it. Only one unbroken part can be kept: the walk with the
 * most distance. Not the longest one in time, or an hour waiting for a jeepney
 * would win from the hike. For the same reason only time spent moving counts
 * for the walks that are left out.
 */
export function rideOffer(points: readonly HikeFix[]): RideOffer | null {
  const { stretches, along } = split(points);
  if (!stretches.some((s) => s.kind === 'ride')) return null;

  const walks = stretches
    .filter((s) => s.kind === 'foot')
    .map((stretch) => {
      const { stats } = computeHikeStats(points.slice(stretch.from, stretch.to + 1));
      return { ...stretch, distanceM: stats.distanceM, movingTimeS: stats.movingTimeS };
    })
    .sort((a, b) => b.distanceM - a.distanceM);
  const [best, ...others] = walks;
  if (!best || best.distanceM < MIN_WALK_M) return { kind: 'all' };
  if (
    sum(others, (w) => w.distanceM) > MAX_DROPPED_WALK_M ||
    sum(others, (w) => w.movingTimeS) > MAX_DROPPED_WALK_S
  ) {
    return { kind: 'middle' };
  }

  let { from, to } = best;
  if (from > 0) {
    const start = points[from].recordedAt + CUT_MARGIN_MS;
    while (from < to && points[from].recordedAt < start) from++;
  }
  if (to < points.length - 1) {
    const end = points[to].recordedAt - CUT_MARGIN_MS;
    while (to > from && points[to].recordedAt > end) to--;
  }
  if (to - from + 1 < MIN_WALK_POINTS) return { kind: 'all' };
  const total = along[along.length - 1];
  return { kind: 'trim', from, to, startM: along[from], endM: total - along[to] };
}

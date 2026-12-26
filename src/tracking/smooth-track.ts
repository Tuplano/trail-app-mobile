import { haversineDistance } from './geo/distance';
import { filterBadPoints, type GpsFix, MAX_SPEED_MPS } from './geo/filter';
import type { LatLng } from './geo/types';

/**
 * How quickly a hiker may change speed or direction, in m/s². It decides how
 * much of a wiggle is believed: lower draws straighter lines but shortens
 * tight switchbacks, higher follows the GPS errors again. In simulated walks
 * 1.5 took away about two thirds of the zigzag on a street and kept the
 * length of switchbacks about right.
 */
const ACCELERATION_MPS2 = 1.5;
/**
 * The same, up to a fix that comes with a speed and heading. Lower, because
 * the phone itself then tells of a turn, so less has to be left open. In
 * simulated walks this took about another third off the zigzag on a street. Lower
 * still would do more, but cuts the corners of switchbacks.
 */
const GUIDED_ACCELERATION_MPS2 = 0.6;

/** Slower than this, in m/s, a phone's heading points anywhere. */
const MIN_HEADING_SPEED_MPS = 0.5;
/** A fix less accurate than this, in meters, has no speed or heading worth using. */
const MAX_HEADING_ACCURACY_M = 20;
/**
 * How far off the phone's own speed may be, in m/s each way: at least this
 * much, and this share of the speed. A share, because a heading that is off
 * by some degrees points further astray the faster the hiker goes.
 */
const SPEED_NOISE_MPS = 0.5;
const SPEED_NOISE_SHARE = 0.2;
/**
 * How well a heading must agree with the way the fixes around it went, as the
 * cosine of the angle between them: 0.5 is 60°. Phones report a turn some
 * seconds late, and sometimes nonsense. The positions decide then.
 */
const MIN_AGREEMENT = 0.5;
/** With fewer than this share of the headings agreeing, the phone's are no good at all. */
const MIN_AGREEING_SHARE = 0.5;

/** A phone that claims to be better than this is too sure of itself, in meters. */
const MIN_ACCURACY_M = 3;
/** For a fix that doesn't say how accurate it is, in meters. */
const UNKNOWN_ACCURACY_M = 10;

/**
 * How fast the hiker may already be going at the first fix, in m/s, each way.
 * Wide on purpose: expecting a slow start would pull the first fixes forward.
 */
const START_SPEED_MPS = MAX_SPEED_MPS;

/**
 * After this long without a good fix (a rest, a pause, a tunnel) nobody knows
 * how the hiker moved, so the line before says nothing about the line after.
 */
const MAX_GAP_MS = 60_000;

/** Meters per degree of latitude. Only has to be close: it is used there and back. */
const METERS_PER_DEGREE = 111_195;

/** A fix with the phone's own speed and heading, which not every fix has. */
export type MovingFix = GpsFix & {
  /** Meters per second. */
  speedMps?: number | null;
  /** The direction of travel in degrees, clockwise from north. */
  headingDeg?: number | null;
};

/**
 * The phone's heading, or null when it doesn't know it. An iPhone says -1
 * then. Android says 0, which is also north: walking exactly north to the
 * last decimal is so rare that losing it costs nothing, while believing every
 * unknown one would pull the line north.
 */
export function knownHeading(degrees: number | null | undefined): number | null {
  return degrees != null && degrees > 0 && degrees < 360 ? degrees : null;
}

/**
 * Takes the GPS wobble out of a recorded track, so a walk along a straight
 * street is drawn (and measured) as one. Only `lat` and `lng` change; the
 * number of fixes, their order and everything else stay. Inputs are not
 * changed: a moved fix is a new object, an unmoved one is the same object.
 *
 * Each position becomes the best guess from its own fix and the ones before
 * and after it: a fix is trusted less the worse its accuracy, and a sudden
 * swerve is trusted less than steady walking. (It's a Kalman filter followed
 * by a Rauch-Tung-Striebel smoother.) So a track that is still being recorded
 * can shift a little at its end when the next fix arrives.
 *
 * Where a fix has the phone's own speed and heading, those help to tell a
 * wobble from a turn: the GPS measures them apart from the position, so they
 * don't wobble along with it. Without them only the positions count.
 *
 * Fixes the shared rules would drop (inaccurate, impossible jumps) are
 * returned as they came and don't pull on their neighbours: those rules run
 * after this, and the server's checks for faked tracks must still see them.
 */
export function smoothTrack<T extends MovingFix>(fixes: readonly T[]): T[] {
  const result = [...fixes];
  const good = filterBadPoints(fixes);

  // Indexes of the good fixes since the last break.
  let stretch: number[] = [];
  const finishStretch = () => {
    const positions = smoothStretch(stretch.map((i) => fixes[i]));
    positions?.forEach(({ lat, lng }, k) => {
      const i = stretch[k];
      result[i] = { ...fixes[i], lat, lng };
    });
    stretch = [];
  };

  let next = 0; // `good` is `fixes` with some left out, in the same order
  fixes.forEach((fix, i) => {
    if (fix !== good[next]) return;
    if (next > 0 && isBreak(good[next - 1], fix)) finishStretch();
    stretch.push(i);
    next++;
  });
  finishStretch();
  return result;
}

/** Whether the track starts anew at `to`: after a long gap, or a jump nobody could walk. */
function isBreak(from: GpsFix, to: GpsFix): boolean {
  const elapsedMs = to.recordedAt - from.recordedAt;
  if (elapsedMs > MAX_GAP_MS) return true;
  // At least a second, like the filter, so a repeated time isn't infinite speed.
  return haversineDistance(from, to) / Math.max(elapsedMs / 1000, 1) > MAX_SPEED_MPS;
}

/**
 * Where the hiker is thought to be: position and speed to the east and north,
 * in meters and m/s, and how unsure that is (variances of the position and the
 * speed, and how the two go together). Both directions are equally unsure, so
 * they share those three.
 */
type State = {
  east: number;
  north: number;
  eastSpeed: number;
  northSpeed: number;
  posVar: number;
  posSpeedCov: number;
  speedVar: number;
};

/** The smoothed positions of one unbroken stretch, or null to leave it as it is. */
function smoothStretch(fixes: readonly MovingFix[]): LatLng[] | null {
  if (fixes.length < 3) return null; // too few to tell wobble from walking

  // Flat meters around the first fix. Longitudes are taken as the short way
  // round, so crossing 180° is a small step and not a trip around the Earth.
  const origin = fixes[0];
  const metersPerDegreeEast = METERS_PER_DEGREE * Math.cos((origin.lat * Math.PI) / 180);

  const velocities = velocitiesOf(fixes);

  // Forwards: guess each fix from the ones before it, then correct the guess
  // with the fix itself.
  const guesses: State[] = [];
  const corrected: State[] = [];
  fixes.forEach((fix, i) => {
    const east = wrapDegrees(fix.lng - origin.lng) * metersPerDegreeEast;
    const north = (fix.lat - origin.lat) * METERS_PER_DEGREE;
    const variance = accuracyOf(fix) ** 2;
    const velocity = velocities[i];
    if (i === 0) {
      const start: State = {
        east,
        north,
        eastSpeed: 0,
        northSpeed: 0,
        posVar: variance,
        posSpeedCov: 0,
        speedVar: START_SPEED_MPS ** 2,
      };
      guesses.push(start);
      corrected.push(velocity ? steer(start, velocity) : start);
      return;
    }
    const acceleration = velocity ? GUIDED_ACCELERATION_MPS2 : ACCELERATION_MPS2;
    const guess = walkOn(corrected[i - 1], secondsBetween(fixes[i - 1], fix), acceleration);
    guesses.push(guess);
    const placed = correct(guess, east, north, variance);
    corrected.push(velocity ? steer(placed, velocity) : placed);
  });

  // Backwards: correct each one again with what came after it.
  const positions: LatLng[] = new Array(fixes.length);
  let later = corrected[fixes.length - 1];
  for (let i = fixes.length - 1; i >= 0; i--) {
    if (i < fixes.length - 1) {
      later = lookBack(corrected[i], guesses[i + 1], later, secondsBetween(fixes[i], fixes[i + 1]));
    }
    const lat = origin.lat + later.north / METERS_PER_DEGREE;
    const lng = wrapDegrees(origin.lng + later.east / metersPerDegreeEast);
    // Broken input (or the very pole). A raw line is better than none.
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
    positions[i] = { lat, lng };
  }
  return positions;
}

/** The state `d` seconds later at the same speed, less sure the longer that is. */
function walkOn(s: State, d: number, acceleration: number): State {
  const q = acceleration ** 2;
  return {
    east: s.east + d * s.eastSpeed,
    north: s.north + d * s.northSpeed,
    eastSpeed: s.eastSpeed,
    northSpeed: s.northSpeed,
    posVar: s.posVar + 2 * d * s.posSpeedCov + d * d * s.speedVar + (q * d ** 3) / 3,
    posSpeedCov: s.posSpeedCov + d * s.speedVar + (q * d * d) / 2,
    speedVar: s.speedVar + q * d,
  };
}

/** The guess, moved towards the measured position by how much that can be trusted. */
function correct(guess: State, east: number, north: number, variance: number): State {
  const posGain = guess.posVar / (guess.posVar + variance);
  const speedGain = guess.posSpeedCov / (guess.posVar + variance);
  const eastOff = east - guess.east;
  const northOff = north - guess.north;
  return {
    east: guess.east + posGain * eastOff,
    north: guess.north + posGain * northOff,
    eastSpeed: guess.eastSpeed + speedGain * eastOff,
    northSpeed: guess.northSpeed + speedGain * northOff,
    posVar: (1 - posGain) * guess.posVar,
    posSpeedCov: (1 - posGain) * guess.posSpeedCov,
    speedVar: guess.speedVar - speedGain * guess.posSpeedCov,
  };
}

/** The state, corrected with the phone's own speed and heading. */
function steer(s: State, velocity: Velocity): State {
  const total = s.speedVar + velocity.variance;
  const eastOff = velocity.east - s.eastSpeed;
  const northOff = velocity.north - s.northSpeed;
  const posGain = s.posSpeedCov / total;
  const speedGain = s.speedVar / total;
  return {
    east: s.east + posGain * eastOff,
    north: s.north + posGain * northOff,
    eastSpeed: s.eastSpeed + speedGain * eastOff,
    northSpeed: s.northSpeed + speedGain * northOff,
    posVar: s.posVar - posGain * s.posSpeedCov,
    posSpeedCov: (1 - speedGain) * s.posSpeedCov,
    speedVar: (1 - speedGain) * s.speedVar,
  };
}

/**
 * The state at one fix, given how far the guess for the next one (`guess`,
 * `d` seconds on) was from where the hiker turned out to be (`later`).
 */
function lookBack(s: State, guess: State, later: State, d: number): State {
  // The gain is s's covariance × the step of `d` seconds × the inverse of the guess's covariance.
  const det = guess.posVar * guess.speedVar - guess.posSpeedCov ** 2;
  const a = s.posVar + d * s.posSpeedCov;
  const b = s.posSpeedCov + d * s.speedVar;
  const posByPos = (a * guess.speedVar - s.posSpeedCov * guess.posSpeedCov) / det;
  const posBySpeed = (s.posSpeedCov * guess.posVar - a * guess.posSpeedCov) / det;
  const speedByPos = (b * guess.speedVar - s.speedVar * guess.posSpeedCov) / det;
  const speedBySpeed = (s.speedVar * guess.posVar - b * guess.posSpeedCov) / det;

  const eastOff = later.east - guess.east;
  const northOff = later.north - guess.north;
  const eastSpeedOff = later.eastSpeed - guess.eastSpeed;
  const northSpeedOff = later.northSpeed - guess.northSpeed;
  return {
    ...s, // how unsure it is now isn't needed for positions, so it isn't updated
    east: s.east + posByPos * eastOff + posBySpeed * eastSpeedOff,
    north: s.north + posByPos * northOff + posBySpeed * northSpeedOff,
    eastSpeed: s.eastSpeed + speedByPos * eastOff + speedBySpeed * eastSpeedOff,
    northSpeed: s.northSpeed + speedByPos * northOff + speedBySpeed * northSpeedOff,
  };
}

/** Speed to the east and north in m/s, and how unsure it is (the same both ways). */
type Velocity = { east: number; north: number; variance: number };

/** Each fix's own speed and heading, or null where they are unknown or can't be trusted. */
function velocitiesOf(fixes: readonly MovingFix[]): (Velocity | null)[] {
  const claimed = fixes.map(velocityOf);
  let known = 0;
  let agreeing = 0;
  const trusted = claimed.map((velocity, i) => {
    if (!velocity) return null;
    known++;
    const before = fixes[Math.max(i - 1, 0)];
    const after = fixes[Math.min(i + 1, fixes.length - 1)];
    if (!agrees(velocity, before, after)) return null;
    agreeing++;
    return velocity;
  });
  return agreeing < known * MIN_AGREEING_SHARE ? fixes.map(() => null) : trusted;
}

/** What a fix says about its own speed and heading, or null when that means nothing. */
function velocityOf({ speedMps, headingDeg, accuracyM }: MovingFix): Velocity | null {
  const heading = knownHeading(headingDeg);
  if (heading === null || speedMps == null) return null;
  if (!(speedMps >= MIN_HEADING_SPEED_MPS && speedMps <= MAX_SPEED_MPS)) return null;
  if (accuracyM == null || !(accuracyM >= 0 && accuracyM <= MAX_HEADING_ACCURACY_M)) return null;
  const radians = (heading * Math.PI) / 180;
  return {
    east: speedMps * Math.sin(radians),
    north: speedMps * Math.cos(radians),
    variance: SPEED_NOISE_MPS ** 2 + (SPEED_NOISE_SHARE * speedMps) ** 2,
  };
}

/** Whether the velocity points roughly the way from `before` to `after`. */
function agrees({ east, north }: Velocity, before: LatLng, after: LatLng): boolean {
  const wentEast = wrapDegrees(after.lng - before.lng) * Math.cos((after.lat * Math.PI) / 180);
  const wentNorth = after.lat - before.lat;
  const cosine =
    (east * wentEast + north * wentNorth) /
    (Math.hypot(east, north) * Math.hypot(wentEast, wentNorth));
  return cosine >= MIN_AGREEMENT; // not a number, so false, when it went nowhere
}

/** How far off a fix may be, in meters. A negative accuracy is iOS for "unknown". */
function accuracyOf({ accuracyM }: GpsFix): number {
  const known = accuracyM != null && accuracyM >= 0;
  return Math.max(known ? accuracyM : UNKNOWN_ACCURACY_M, MIN_ACCURACY_M);
}

/** Never negative: a clock set back counts as no time passing. */
const secondsBetween = (from: GpsFix, to: GpsFix): number =>
  Math.max((to.recordedAt - from.recordedAt) / 1000, 0);

/** The same angle between -180 and 180. */
function wrapDegrees(degrees: number): number {
  if (degrees > 180) return degrees - 360;
  if (degrees < -180) return degrees + 360;
  return degrees;
}

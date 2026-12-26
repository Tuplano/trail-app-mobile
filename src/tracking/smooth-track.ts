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
 * Fixes the shared rules would drop (inaccurate, impossible jumps) are
 * returned as they came and don't pull on their neighbours: those rules run
 * after this, and the server's checks for faked tracks must still see them.
 */
export function smoothTrack<T extends GpsFix>(fixes: readonly T[]): T[] {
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
function smoothStretch(fixes: readonly GpsFix[]): LatLng[] | null {
  if (fixes.length < 3) return null; // too few to tell wobble from walking

  // Flat meters around the first fix. Longitudes are taken as the short way
  // round, so crossing 180° is a small step and not a trip around the Earth.
  const origin = fixes[0];
  const metersPerDegreeEast = METERS_PER_DEGREE * Math.cos((origin.lat * Math.PI) / 180);

  // Forwards: guess each fix from the ones before it, then correct the guess
  // with the fix itself.
  const guesses: State[] = [];
  const corrected: State[] = [];
  fixes.forEach((fix, i) => {
    const east = wrapDegrees(fix.lng - origin.lng) * metersPerDegreeEast;
    const north = (fix.lat - origin.lat) * METERS_PER_DEGREE;
    const variance = accuracyOf(fix) ** 2;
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
      corrected.push(start);
      return;
    }
    const guess = walkOn(corrected[i - 1], secondsBetween(fixes[i - 1], fix));
    guesses.push(guess);
    corrected.push(correct(guess, east, north, variance));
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
function walkOn(s: State, d: number): State {
  const q = ACCELERATION_MPS2 ** 2;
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

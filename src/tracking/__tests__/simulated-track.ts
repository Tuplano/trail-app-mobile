import type { PathPoint } from '@/db/track-points';

/**
 * For tests only: made-up recordings with realistic GPS errors, the same on
 * every run. The place is made up too.
 */

/** A part of a trip: `seconds` at `kmh`, or between two speeds that change every 20 s. */
export type Leg = { seconds: number; kmh: number | [number, number] };

export type Phone = {
  /** Seconds between fixes at most: 5 on Android, about 1 on an iPhone. */
  everyS: number;
  /** How far off the GPS is, in meters: slowly drifting, and jittering. */
  driftM: number;
  wobbleM: number;
  accuracyM: number;
};
export const ANDROID: Phone = { everyS: 5, driftM: 4, wobbleM: 3, accuracyM: 6 };
export const IPHONE: Phone = { ...ANDROID, everyS: 1 };
/** Between buildings. */
export const TOWN: Phone = { everyS: 5, driftM: 10, wobbleM: 6, accuracyM: 18 };

const LAT = 10;
const LNG = 20;
const START = 1_700_000_000_000;
const PER_DEG_NORTH = 111_195;
const PER_DEG_EAST = PER_DEG_NORTH * Math.cos((LAT * Math.PI) / 180);

/** A fix `seconds` after the start, meters east and north of the made-up place. */
export const fixAt = (
  seconds: number,
  east: number,
  north: number,
  accuracyM: number | null = 6,
): PathPoint => ({
  recordedAt: START + seconds * 1000,
  lat: LAT + north / PER_DEG_NORTH,
  lng: LNG + east / PER_DEG_EAST,
  altitudeM: 100,
  accuracyM,
});

/** The same fix, thrown off by some meters. */
export const moved = (p: PathPoint, east: number, north: number): PathPoint => ({
  ...p,
  lat: p.lat + north / PER_DEG_NORTH,
  lng: p.lng + east / PER_DEG_EAST,
});

export const secondsOf = (p: PathPoint) => (p.recordedAt - START) / 1000;

/** Random numbers between 0 and 1 that are the same on every run (mulberry32). */
export function randomNumbers(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * Records a trip along a winding road as the phone would: a fix after each
 * 5 m, at most one per `everyS`. So standing still gives few or none.
 */
export function recordTrip(legs: Leg[], seed: number, phone: Phone = ANDROID): PathPoint[] {
  const random = randomNumbers(seed);
  const bell = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  /** An error that lasts about `seconds` before it's another one. */
  const error = (size: number, seconds: number) => {
    const keep = Math.exp(-1 / seconds);
    let value = bell() * size;
    return () => (value = keep * value + Math.sqrt(1 - keep * keep) * size * bell());
  };
  const errors = [0, 1].map(() => [error(phone.driftM, 60), error(phone.wobbleM, 4)]);

  const fixes: PathPoint[] = [];
  let last: { t: number; x: number; y: number } | null = null;
  let [t, east, north, along, speed] = [0, 0, 0, 0, 0];
  for (const { seconds, kmh } of legs) {
    let aim = 0;
    for (let s = 0; s < seconds; s++, t++) {
      if (s % 20 === 0) aim = (typeof kmh === 'number' ? kmh : kmh[0] + random() * (kmh[1] - kmh[0])) / 3.6;
      // Vehicles and runners speed up and brake at 1.5 m/s².
      speed += Math.max(-1.5, Math.min(1.5, aim - speed));
      along += speed;
      const heading = 0.6 * Math.sin(along / 180);
      east += speed * Math.cos(heading);
      north += speed * Math.sin(heading);
      const [x, y] = [east + errors[0][0]() + errors[0][1](), north + errors[1][0]() + errors[1][1]()];
      if (last && (t - last.t < phone.everyS || Math.hypot(x - last.x, y - last.y) < 5)) continue;
      last = { t, x, y };
      fixes.push(fixAt(t, x, y, phone.accuracyM));
    }
  }
  return fixes;
}

export const walk = (seconds: number): Leg[] => [{ seconds, kmh: [3.5, 5.5] }];
/** 20 to 25 km/h with a 15 s stop every two minutes. */
export const tricycle = (seconds: number): Leg[] =>
  Array.from({ length: Math.round(seconds / 120) }, (): Leg[] => [
    { seconds: 105, kmh: [20, 25] },
    { seconds: 15, kmh: 0 },
  ]).flat();
export const car = (seconds: number): Leg[] => [{ seconds, kmh: [50, 65] }];
/** 25 to 40 km/h, with 90 s in traffic halfway. */
export const jeepney = (seconds: number): Leg[] => [
  { seconds: seconds / 2, kmh: [25, 40] },
  { seconds: 90, kmh: 0 },
  { seconds: seconds / 2, kmh: [25, 40] },
];

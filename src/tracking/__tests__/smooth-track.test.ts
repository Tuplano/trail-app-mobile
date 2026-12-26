import type { PathPoint } from '@/db/track-points';

import { haversineDistance } from '../geo/distance';
import { computeStats, computeTrack } from '../hike-stats';
import { knownHeading, type MovingFix, smoothTrack } from '../smooth-track';

/** Meters east and north of a made-up spot. */
type Spot = [east: number, north: number];

const LAT = 10;
const LNG = 20;
const PER_DEG_NORTH = 111_195;
const PER_DEG_EAST = PER_DEG_NORTH * Math.cos((LAT * Math.PI) / 180);

const at = ([east, north]: Spot, seconds: number, accuracyM: number | null = 5): PathPoint => ({
  recordedAt: 1_700_000_000_000 + seconds * 1000,
  lat: LAT + north / PER_DEG_NORTH,
  lng: LNG + east / PER_DEG_EAST,
  altitudeM: 100,
  accuracyM,
});
const spotOf = (p: { lat: number; lng: number }): Spot => [
  (p.lng - LNG) * PER_DEG_EAST,
  (p.lat - LAT) * PER_DEG_NORTH,
];
const apart = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lengthOf = (route: Spot[]) =>
  route.slice(1).reduce((sum, spot, i) => sum + apart(route[i], spot), 0);

/** Where someone is after walking `meters` along the route. */
function along(route: Spot[], meters: number): Spot {
  for (let i = 1; i < route.length; i++) {
    const leg = apart(route[i - 1], route[i]);
    if (meters <= leg) {
      const f = meters / leg;
      const [a, b] = [route[i - 1], route[i]];
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    meters -= leg;
  }
  return route.at(-1)!;
}

/** Random numbers that are the same on every run (mulberry32), as a bell curve around 0. */
function bellCurve(seed: number): () => number {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
}

/**
 * Records a walk the way a phone in a town does: the GPS is off by a slow
 * drift (~4 m, over a minute) and a quicker wobble (~3 m, over a few
 * seconds), and a fix comes after each 5 m.
 */
function record(route: Spot[], speedMps: number, seed: number): PathPoint[] {
  const random = bellCurve(seed);
  const error = (size: number, seconds: number) => {
    const keep = Math.exp(-1 / seconds);
    let value = random() * size;
    return () => (value = keep * value + Math.sqrt(1 - keep * keep) * size * random());
  };
  const drift = [error(4, 60), error(4, 60)];
  const wobble = [error(3, 4), error(3, 4)];
  const fixes: PathPoint[] = [];
  let last: Spot | null = null;
  for (let t = 0; t <= lengthOf(route) / speedMps; t++) {
    const [east, north] = along(route, t * speedMps);
    const spot: Spot = [east + drift[0]() + wobble[0](), north + drift[1]() + wobble[1]()];
    if (last && apart(last, spot) < 5) continue;
    fixes.push(at(spot, t, 6));
    last = spot;
  }
  return fixes;
}

/** How much the drawn line turns from one step to the next, on average, in degrees. */
function wiggle(points: PathPoint[]): number {
  const spots = points.map(spotOf);
  const headings = spots.slice(1).map((b, i) => Math.atan2(b[1] - spots[i][1], b[0] - spots[i][0]));
  const turns = headings.slice(1).map((h, i) => {
    const turn = h - headings[i];
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
  });
  return ((turns.reduce((a, b) => a + b, 0) / turns.length) * 180) / Math.PI;
}

/** Averages over a few recordings, so one lucky or unlucky walk doesn't decide. */
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const average = (measure: (seed: number) => number) =>
  SEEDS.reduce((sum, seed) => sum + measure(seed), 0) / SEEDS.length;

/** `legs` legs of `leg` meters, each `rise` meters above the last. */
const switchbacks = (leg: number, rise: number, legs: number): Spot[] =>
  Array.from({ length: legs }, (_, i): Spot[] => {
    const side = i % 2 ? 0 : leg;
    return [
      [side, i * rise],
      [side, (i + 1) * rise],
    ];
  }).reduce<Spot[]>((route, turn) => [...route, ...turn], [[0, 0]]);

describe('smoothTrack on simulated walks', () => {
  it('straightens a street, and brings its distance closer to the truth', () => {
    const street: Spot[] = [[0, 0], [0, 600]];
    const drawn = (fixes: PathPoint[]) => wiggle(computeTrack(fixes).path);
    const raw = average((seed) => drawn(record(street, 1.3, seed)));
    const smoothed = average((seed) => drawn(smoothTrack(record(street, 1.3, seed))));
    expect(smoothed).toBeLessThan(raw / 2);

    const off = (fixes: PathPoint[]) => computeStats(fixes).distanceM / 600 - 1;
    const rawOff = average((seed) => off(record(street, 1.3, seed)));
    const smoothedOff = average((seed) => off(smoothTrack(record(street, 1.3, seed))));
    expect(rawOff).toBeGreaterThan(0.1);
    expect(Math.abs(smoothedOff)).toBeLessThan(0.06);
  });

  // Lengths: a 60 m leg must come out right, a 25 m one may lose a little.
  it.each([
    { leg: 60, rise: 8, speed: 0.9, shortest: 0.95, longest: 1.05 },
    { leg: 25, rise: 6, speed: 0.8, shortest: 0.85, longest: 1.05 },
  ])('keeps $leg m switchbacks', ({ leg, rise, speed, shortest, longest }) => {
    const route = switchbacks(leg, rise, 10);
    const ratio = average(
      (seed) => computeStats(smoothTrack(record(route, speed, seed))).distanceM / lengthOf(route),
    );
    expect(ratio).toBeGreaterThan(shortest);
    expect(ratio).toBeLessThan(longest);

    // Walked with perfect GPS, the line still reaches into every corner.
    const perfect = Array.from({ length: Math.floor(lengthOf(route) / 5) }, (_, i) =>
      at(along(route, i * 5), (i * 5) / speed),
    );
    const spots = smoothTrack(perfect).map(spotOf);
    for (const corner of route.slice(0, -2)) {
      expect(Math.min(...spots.map((spot) => apart(spot, corner)))).toBeLessThan(3);
    }
  });

  it('leaves a perfect straight line where it was', () => {
    const fixes = Array.from({ length: 100 }, (_, i) => at([i * 3, i * 4], i * 4));
    smoothTrack(fixes).forEach((p, i) => {
      expect(haversineDistance(p, fixes[i])).toBeLessThan(0.3);
    });
  });

  it('copes with a tricycle ride followed by walking', () => {
    const ride = Array.from({ length: 60 }, (_, i) => at([0, i * 9], i));
    const walk = Array.from({ length: 60 }, (_, i) => at([(i + 1) * 5, 59 * 9], 60 + i * 4));
    const fixes = [...ride, ...walk];
    const smoothed = smoothTrack(fixes);
    const furthest = Math.max(...smoothed.map((p, i) => haversineDistance(p, fixes[i])));
    // Only at the corner, where it goes from 9 m/s to walking at once: no real ride does.
    expect(furthest).toBeLessThan(6);
    expect(haversineDistance(smoothed[100], fixes[100])).toBeLessThan(0.1);
    const truth = 59 * 9 + 300;
    expect(Math.abs(computeStats(smoothed).distanceM / truth - 1)).toBeLessThan(0.03);
  });
});

/** What the phone says about its own speed and heading. */
type Compass = {
  /** How far off its speed is, in m/s each way: 0.4 is a heading some 15 to 20° off on foot. */
  noise?: number;
  /** How late it notices a turn, in seconds. */
  late?: number;
  /** Which share of the headings points anywhere. */
  rubbish?: number;
};

/** `record`, with the phone's own speed and heading at each fix. The positions are the same. */
function recordMoving(
  route: Spot[],
  speedMps: number,
  seed: number,
  { noise = 0.4, late = 1, rubbish = 0 }: Compass = {},
): (PathPoint & MovingFix)[] {
  const random = bellCurve(seed + 1000);
  return record(route, speedMps, seed).map((fix, i) => {
    const seconds = (fix.recordedAt - at([0, 0], 0).recordedAt) / 1000;
    const walked = Math.max(0, seconds - late) * speedMps;
    const before = along(route, Math.max(0, walked - speedMps / 2));
    const after = along(route, walked + speedMps / 2);
    const east = after[0] - before[0] + noise * random();
    const north = after[1] - before[1] + noise * random();
    const known = (Math.atan2(east, north) * 180) / Math.PI;
    // Evenly spread, so exactly this share: every 4th for 0.25.
    const wrong = Math.floor((i + 1) * rubbish) > Math.floor(i * rubbish);
    const heading = wrong ? i * 137.5 : known;
    return {
      ...fix,
      speedMps: Math.hypot(east, north),
      headingDeg: ((heading % 360) + 360) % 360,
    };
  });
}

const positionsOf = (fixes: PathPoint[]) => fixes.map(({ lat, lng }) => ({ lat, lng }));
const without = (fixes: (PathPoint & MovingFix)[]): PathPoint[] =>
  fixes.map(({ headingDeg, ...fix }) => fix);

describe("smoothTrack with the phone's own speed and heading", () => {
  const street: Spot[] = [[0, 0], [30, 600]];
  const drawn = (fixes: PathPoint[]) => wiggle(computeTrack(smoothTrack(fixes)).path);
  const lengthRatio = (route: Spot[], fixes: PathPoint[]) =>
    computeStats(smoothTrack(fixes)).distanceM / lengthOf(route);

  it.each([
    { name: 'as phones give them', compass: {}, most: 0.7 },
    { name: 'three seconds late', compass: { late: 3 }, most: 0.7 },
    { name: 'a quarter rubbish', compass: { rubbish: 0.25 }, most: 0.9 },
  ])('draws a street straighter, with headings $name', ({ compass, most }) => {
    const walk = (seed: number) => recordMoving(street, 1.3, seed, compass);
    const before = average((seed) => drawn(without(walk(seed))));
    expect(average((seed) => drawn(walk(seed)))).toBeLessThan(before * most);
    const ratio = average((seed) => lengthRatio(street, walk(seed)));
    expect(ratio).toBeGreaterThan(0.98);
    expect(ratio).toBeLessThan(1.03);
  });

  it.each([
    { leg: 60, rise: 8, speed: 0.9, shortest: 0.94 },
    { leg: 25, rise: 6, speed: 0.8, shortest: 0.85 },
  ])('keeps $leg m switchbacks, also with late headings', ({ leg, rise, speed, shortest }) => {
    const route = switchbacks(leg, rise, 10);
    for (const compass of [{}, { late: 3 }, { rubbish: 0.25 }]) {
      const ratio = average((seed) =>
        lengthRatio(route, recordMoving(route, speed, seed, compass)),
      );
      expect(ratio).toBeGreaterThan(shortest);
      expect(ratio).toBeLessThan(1.05);
    }
  });

  it('gives exactly the same line as before without a usable heading', () => {
    const walk = recordMoving(street, 1.3, 1);
    const plain = smoothTrack(without(walk));
    const useless: Partial<MovingFix>[] = [
      { headingDeg: null },
      { headingDeg: undefined },
      { headingDeg: 0 }, // Android's "unknown"
      { headingDeg: -1 }, // an iPhone's
      { headingDeg: NaN },
      { headingDeg: 400 },
      { speedMps: null },
      { speedMps: -1 },
      { speedMps: 0.4 }, // too slow for a heading
      { speedMps: NaN },
      { speedMps: 50 },
    ];
    for (const change of useless) {
      const smoothed = smoothTrack(walk.map((fix) => ({ ...fix, ...change })));
      expect(positionsOf(smoothed)).toEqual(positionsOf(plain));
    }
    // An inaccurate or unknown position comes with a heading as poor.
    for (const accuracyM of [25, null, -1]) {
      const poor = walk.map((fix) => ({ ...fix, accuracyM }));
      expect(positionsOf(smoothTrack(poor))).toEqual(positionsOf(smoothTrack(without(poor))));
    }
  });

  it('still draws the line it drew before headings were used', () => {
    // Worked out by the version of smoothTrack before them.
    const fixes = Array.from({ length: 6 }, (_, i) => ({
      recordedAt: 1_700_000_000_000 + i * 5000,
      lat: 10 + i * 0.00006,
      lng: 20 + (i % 2) * 0.00005,
      accuracyM: 5,
    }));
    const before = [
      [10.000000525991517, 20.000006545426494],
      [10.000059553111653, 20.00003213360384],
      [10.000119892697759, 20.00002161774272],
      [10.000180018115223, 20.000028325991526],
      [10.000240011445847, 20.000017591686905],
      [10.000299998638, 20.00004378554852],
    ];
    smoothTrack(fixes).forEach((p, i) => {
      expect(p.lat).toBeCloseTo(before[i][0], 10);
      expect(p.lng).toBeCloseTo(before[i][1], 10);
    });
  });

  it("isn't bent by a heading that points the wrong way", () => {
    const walk = recordMoving(street, 1.3, 1);
    const turned = walk.map((fix, i) =>
      i === 20 ? { ...fix, headingDeg: (fix.headingDeg! + 180) % 360 } : fix,
    );
    const unknown = walk.map((fix, i) => (i === 20 ? { ...fix, headingDeg: null } : fix));
    expect(positionsOf(smoothTrack(turned))).toEqual(positionsOf(smoothTrack(unknown)));
  });

  it('uses none of the headings when most are wrong', () => {
    const walk = recordMoving(street, 1.3, 1, { rubbish: 1 });
    expect(positionsOf(smoothTrack(walk))).toEqual(positionsOf(smoothTrack(without(walk))));
  });

  it('works across the 180° line', () => {
    const fixes = Array.from({ length: 21 }, (_, i) => {
      const lng = 180 + (i - 10) * 0.00006;
      const fix = at([0, 0], i * 5);
      return { ...fix, lat: -17, lng: lng > 180 ? lng - 360 : lng, speedMps: 1.27, headingDeg: 90 };
    });
    smoothTrack(fixes).forEach((p, i) => {
      expect(Math.abs(p.lng)).toBeLessThanOrEqual(180);
      expect(haversineDistance(p, fixes[i])).toBeLessThan(1);
    });
  });

  it("doesn't change the fixes it was given", () => {
    const walk = recordMoving(street, 1.3, 1);
    const copy = structuredClone(walk);
    const smoothed = smoothTrack(walk);
    expect(walk).toEqual(copy);
    expect(smoothed.map((p) => p.headingDeg)).toEqual(walk.map((p) => p.headingDeg));
  });
});

describe('knownHeading', () => {
  it('is null for what phones say when they do not know', () => {
    expect([0.1, 90, 359.9].map(knownHeading)).toEqual([0.1, 90, 359.9]);
    for (const unknown of [0, -1, 360, NaN, Infinity, null, undefined]) {
      expect(knownHeading(unknown)).toBeNull();
    }
  });
});

describe('smoothTrack and bad fixes', () => {
  const walk = (count: number, from = 0, seconds = 0) =>
    Array.from({ length: count }, (_, i) => at([(i % 2) * 4, from + i * 6], seconds + i * 5));

  it('returns fixes the rules drop as they came, without bending the line', () => {
    const clean = walk(20);
    const spike = at([400, 60], 47);
    const guess = at([25, 62], 48, 80);
    const smoothed = smoothTrack([...clean.slice(0, 10), spike, guess, ...clean.slice(10)]);

    expect(smoothed[10]).toBe(spike);
    expect(smoothed[11]).toBe(guess);
    expect([...smoothed.slice(0, 10), ...smoothed.slice(12)]).toEqual(smoothTrack(clean));
  });

  it("doesn't pull the line across a long gap", () => {
    const before = walk(10);
    const after = walk(10, 300, 45 + 61);
    const both = smoothTrack([...before, ...after]);
    expect(both.slice(0, 10)).toEqual(smoothTrack(before));
    expect(both.slice(10)).toEqual(smoothTrack(after));
  });

  it("doesn't pull the line across a jump to somewhere else", () => {
    const wrong = walk(10);
    const real = walk(10, 5000, 50); // agrees with itself, so the rules follow it
    const both = smoothTrack([...wrong, ...real]);
    expect(both.slice(0, 10)).toEqual(smoothTrack(wrong));
    expect(both.slice(10)).toEqual(smoothTrack(real));
  });
});

describe('smoothTrack in general', () => {
  it('changes only the position, and not the fixes it was given', () => {
    const fixes = record([[0, 0], [0, 100]], 1.3, 1).map((fix, seq) => ({
      ...fix,
      seq,
      speedMps: 1.3,
      pressureHpa: 1000 + seq,
    }));
    const copy = structuredClone(fixes);
    const smoothed = smoothTrack(fixes);

    expect(fixes).toEqual(copy);
    expect(smoothed).toEqual(
      fixes.map((fix) => ({ ...fix, lat: expect.any(Number), lng: expect.any(Number) })),
    );
    expect(smoothed[5].lng).not.toBe(fixes[5].lng);
  });

  it('leaves one or two fixes as they are', () => {
    const two = [at([0, 0], 0), at([3, 5], 5)];
    expect(smoothTrack([])).toEqual([]);
    expect(smoothTrack(two.slice(1))).toEqual(two.slice(1));
    expect(smoothTrack(two)).toEqual(two);
  });

  it('copes with repeated and backwards times, and repeated fixes', () => {
    const again = at([0, 10], 10);
    const fixes = [
      at([0, 0], 0),
      again,
      again,
      at([2, 10], 10),
      at([0, 15], 8),
      at([0, 20], 20),
      at([0, 25], 25),
    ];
    const smoothed = smoothTrack(fixes);
    expect(smoothed).toHaveLength(fixes.length);
    smoothed.forEach((p, i) => expect(haversineDistance(p, fixes[i])).toBeLessThan(10));
  });

  it('copes with a missing, unknown or perfect accuracy', () => {
    for (const accuracyM of [null, undefined, -1, 0]) {
      const fixes = Array.from({ length: 10 }, (_, i) => ({ ...at([0, i * 6], i * 5), accuracyM }));
      smoothTrack(fixes).forEach((p, i) => {
        expect(haversineDistance(p, fixes[i])).toBeLessThan(1);
      });
    }
  });

  it('walks across the 180° line', () => {
    const fixes = Array.from({ length: 21 }, (_, i) => {
      const lng = 180 + (i - 10) * 0.00006;
      return { ...at([0, 0], i * 5), lat: -17, lng: lng > 180 ? lng - 360 : lng };
    });
    const smoothed = smoothTrack(fixes);
    smoothed.forEach((p, i) => {
      expect(Math.abs(p.lng)).toBeLessThanOrEqual(180);
      expect(haversineDistance(p, fixes[i])).toBeLessThan(1);
    });
    expect(computeStats(smoothed).distanceM).toBeCloseTo(computeStats(fixes).distanceM, 0);
  });

  it('keeps the raw line when the numbers make no sense', () => {
    const fixes = Array.from({ length: 10 }, (_, i) => at([(i % 2) * 4, i * 6], i * 5));
    fixes[0] = { ...fixes[0], recordedAt: NaN };
    expect(smoothTrack(fixes)).toEqual(fixes);
  });

  it('smooths a long hike in one quick pass', () => {
    const fixes = Array.from({ length: 10_000 }, (_, i) => at([(i % 2) * 4, i * 6], i * 5));
    const started = performance.now();
    expect(smoothTrack(fixes)).toHaveLength(10_000);
    // About 5 ms in plain Node; Jest and a busy CI machine are far slower.
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

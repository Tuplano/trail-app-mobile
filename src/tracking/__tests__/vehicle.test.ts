import type { PathPoint } from '@/db/track-points';

import { smoothTrack } from '../smooth-track';
import { findRides, inVehicle, rideOffer } from '../vehicle';
import {
  ANDROID,
  car,
  fixAt,
  IPHONE,
  jeepney,
  type Leg,
  moved,
  randomNumbers,
  recordTrip,
  secondsOf,
  TOWN,
  tricycle,
  walk,
} from './simulated-track';

const SEEDS = [1, 2, 3];
const PHONES = [
  ['Android', ANDROID],
  ['iPhone', IPHONE],
  ['town', TOWN],
] as const;

/** When the live check first says yes, checking about every 10 s; null if it never does. */
function firstWarning(fixes: PathPoint[]): number | null {
  let checked = -Infinity;
  for (let i = 0; i < fixes.length; i++) {
    const seconds = secondsOf(fixes[i]);
    if (seconds - checked < 10) continue;
    checked = seconds;
    if (inVehicle(fixes.slice(Math.max(0, i - 199), i + 1))) return seconds;
  }
  return null;
}

const RUN: Leg[] = [{ seconds: 1200, kmh: [10, 12] }];
const DOWNHILL: Leg[] = [...walk(300), { seconds: 60, kmh: 20 }, ...walk(300)];

describe.each(PHONES)('on foot (%s)', (_, phone) => {
  it.each([
    ['walking', walk(1800)],
    ['running at 11 km/h', RUN],
    ['a one-minute sprint downhill', DOWNHILL],
    ['a sprint at the very end', DOWNHILL.slice(0, 2)],
  ])('%s is never a ride', (_name, legs) => {
    for (const seed of SEEDS) {
      const raw = recordTrip(legs, seed, phone);
      expect(firstWarning(raw)).toBeNull();
      expect(rideOffer(smoothTrack(raw))).toBeNull();
    }
  });
});

describe.each(PHONES)('in a vehicle (%s)', (_, phone) => {
  it.each([
    ['tricycle with stops', tricycle(720)],
    ['car, too fast for the shared rules', car(600)],
    ['jeepney with 90 s in traffic', jeepney(480)],
  ])('%s: warns soon after two minutes, and finds no hike in it', (_name, legs) => {
    for (const seed of SEEDS) {
      const raw = recordTrip(legs, seed, phone);
      const warned = firstWarning(raw)!;
      expect(warned).toBeGreaterThanOrEqual(120);
      expect(warned).toBeLessThan(150);
      expect(rideOffer(smoothTrack(raw))).toEqual({ kind: 'all' });
      expect(findRides(smoothTrack(raw)).filter((s) => s.kind === 'ride')).toHaveLength(1);
    }
  });
});

describe('bad GPS is not a ride', () => {
  const stroll = () => recordTrip(walk(1200), 7);
  const expectOnFoot = (fixes: PathPoint[]) => {
    expect(firstWarning(fixes)).toBeNull();
    expect(rideOffer(smoothTrack(fixes))).toBeNull();
  };

  it('ignores lone spikes, also several of them', () => {
    const random = randomNumbers(3);
    const far = () => (random() - 0.5) * 3000;
    expectOnFoot(stroll().map((p, i) => (i === 60 ? moved(p, 1000, 800) : p)));
    expectOnFoot(stroll().map((p, i) => (i % 6 === 3 ? moved(p, far(), far()) : p)));
  });

  it('ignores a jump to another place, whether it returns or stays', () => {
    const jump = (from: number, to: number) =>
      stroll().map((p, i) => (i >= from && i < to ? moved(p, 1500, 0) : p));
    expectOnFoot(jump(60, 63));
    expectOnFoot(jump(60, Infinity));
  });

  it('ignores fixes that jump back and forth', () => {
    expect(firstWarning(stroll().map((p, i) => (i % 2 ? moved(p, 60, 60) : p)))).toBeNull();
    // A long rest indoors.
    expectOnFoot(Array.from({ length: 200 }, (_, i) => fixAt(i * 5, i % 2 ? 120 : 0, 0)));
  });

  it('ignores inaccurate fixes', () => {
    const fixes = Array.from({ length: 60 }, (_, i) => fixAt(i * 5, i * 50, 0, 80));
    expect(inVehicle(fixes)).toBe(false);
    expect(rideOffer(fixes)).toBeNull();
  });
});

describe('inVehicle', () => {
  const at36kmh = (count: number, stepS = 5) =>
    Array.from({ length: count }, (_, i) => fixAt(i * stepS, i * stepS * 10, 0));

  it('needs two minutes of data', () => {
    expect(inVehicle([])).toBe(false);
    expect(inVehicle(at36kmh(1))).toBe(false);
    expect(inVehicle(at36kmh(24))).toBe(false); // 115 s
    expect(inVehicle(at36kmh(25))).toBe(true); // 120 s
  });

  it('works without knowing the accuracy', () => {
    expect(inVehicle(at36kmh(30).map((p) => ({ ...p, accuracyM: null })))).toBe(true);
  });

  it('says no when there are long gaps: nobody knows what happened in them', () => {
    expect(inVehicle(at36kmh(10, 60))).toBe(false);
  });
});

describe('findRides', () => {
  it('covers every fix, in order', () => {
    const track = smoothTrack(recordTrip([...walk(600), ...car(300), ...walk(600)], 2));
    const parts = findRides(track);
    expect(parts.map((p) => p.kind)).toEqual(['foot', 'ride', 'foot']);
    expect(parts[0].from).toBe(0);
    expect(parts[1].from).toBe(parts[0].to);
    expect(parts[2].from).toBe(parts[1].to);
    expect(parts[2].to).toBe(track.length - 1);
  });

  it('handles empty and tiny tracks', () => {
    expect(findRides([])).toEqual([]);
    expect(findRides([fixAt(0, 0, 0)])).toEqual([{ kind: 'foot', from: 0, to: 0 }]);
    expect(findRides([fixAt(0, 0, 0, 90), fixAt(5, 9, 0, 90)])).toHaveLength(1);
    expect(rideOffer([])).toBeNull();
  });

  it('is quick, also for a very long hike', () => {
    const track = Array.from({ length: 10_000 }, (_, i) => fixAt(i * 5, i * 6, 0));
    const start = performance.now();
    findRides(track);
    expect(performance.now() - start).toBeLessThan(1000); // about 50 ms; test computers can be busy
  });
});

describe.each(PHONES)('rideOffer (%s)', (_, phone) => {
  /** The offer for each seed, with the kept part in seconds since the start. */
  const offers = (legs: Leg[]) =>
    SEEDS.map((seed) => {
      const track = smoothTrack(recordTrip(legs, seed, phone));
      const offer = rideOffer(track);
      if (offer?.kind !== 'trim') throw new Error(`Expected a trim, got ${offer?.kind}`);
      return {
        ...offer,
        fromS: secondsOf(track[offer.from]),
        toS: secondsOf(track[offer.to]),
        last: track.length - 1,
      };
    });

  it.each([
    // The last seconds of the ride itself: a tricycle leg ends with a 15 s stop.
    ['tricycle', tricycle(720), 705],
    ['car', car(600), 600],
    ['jeepney', jeepney(480), 570],
  ])('leaves out a %s at the start, cut within 30 s of getting off', (_name, ride, rideEnds) => {
    for (const offer of offers([...ride, ...walk(1200)])) {
      expect(offer.fromS).toBeGreaterThanOrEqual(rideEnds);
      expect(offer.fromS).toBeLessThan(rideEnds + 30);
      expect(offer.to).toBe(offer.last);
      expect(offer.endM).toBe(0);
      expect(offer.startM).toBeGreaterThan(3000);
    }
  });

  it.each([
    ['tricycle', tricycle(720)],
    ['car', car(600)],
  ])('leaves out a %s at the end', (_name, ride) => {
    for (const offer of offers([...walk(1200), ...ride])) {
      expect(offer.from).toBe(0);
      expect(offer.startM).toBe(0);
      expect(offer.toS).toBeLessThanOrEqual(1200);
      expect(offer.toS).toBeGreaterThan(1170);
      expect(offer.endM).toBeGreaterThan(3000);
    }
  });

  it('leaves out two rides with a short walk between them', () => {
    for (const between of [150, 300]) {
      const rides = 480 + between + 480;
      for (const offer of offers([
        ...tricycle(480),
        ...walk(between),
        ...tricycle(480),
        ...walk(1200),
      ])) {
        expect(offer.fromS).toBeGreaterThanOrEqual(rides - 15);
        expect(offer.fromS).toBeLessThan(rides + 20);
      }
    }
  });

  it('leaves out a ride at both ends', () => {
    for (const offer of offers([...tricycle(480), ...walk(1200), ...car(300)])) {
      expect(offer.startM).toBeGreaterThan(2000);
      expect(offer.endM).toBeGreaterThan(3000);
    }
  });

  it("doesn't count waiting for the ride as a walk", () => {
    const legs: Leg[] = [...walk(60), { seconds: 1500, kmh: 0 }, ...tricycle(480), ...walk(1200)];
    for (const offer of offers(legs)) expect(offer.fromS).toBeGreaterThan(2000);
  });

  it("can't leave out a ride between two walks", () => {
    for (const seed of SEEDS) {
      const track = smoothTrack(recordTrip([...walk(1200), ...tricycle(600), ...walk(900)], seed, phone));
      expect(rideOffer(track)).toEqual({ kind: 'middle' });
    }
  });

  it('finds no hike in a ride with a few steps after it', () => {
    for (const seed of SEEDS) {
      const track = smoothTrack(recordTrip([...tricycle(600), ...walk(90)], seed, phone));
      expect(rideOffer(track)).toEqual({ kind: 'all' });
    }
  });
});

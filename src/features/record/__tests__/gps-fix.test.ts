import { type Here, isGoodGps, nextHere } from '../gps-fix';

const NOW = 1_700_000_000_000;
const PER_METER = 1 / 111_195;

/** A fix some meters north of a made-up place. */
const fix = (north: number, accuracyM: number | null = 8, at = NOW) => ({
  lat: 10 + north * PER_METER,
  lng: 20,
  at,
  accuracyM,
});
const live = { live: true, now: NOW };

describe('isGoodGps', () => {
  it('is good up to 20 m, and never when unknown', () => {
    expect([0, 8, 20].map(isGoodGps)).toEqual([true, true, true]);
    expect([null, -1, NaN, 20.1, 65].map(isGoodGps)).toEqual([false, false, false, false, false]);
  });
});

describe('nextHere', () => {
  const first = nextHere(null, fix(0), live);

  it('takes the place and accuracy of a live fix', () => {
    expect(first).toEqual({ spot: [20, 10], at: NOW, accuracyM: 8 });
  });

  it("doesn't know the accuracy from a last known position, however good it was", () => {
    expect(nextHere(null, fix(0, 3), { live: false, now: NOW }).accuracyM).toBeNull();
    // Nor from an old one the phone hands over as its first live fix.
    expect(nextHere(null, fix(0, 3, NOW - 60_000), live).accuracyM).toBeNull();
  });

  it('ignores a remembered fix older than what it knows', () => {
    expect(nextHere(first, fix(500, 5, NOW - 1), { live: false, now: NOW })).toBe(first);
  });

  it('stands still for less than 2 m, without a new object', () => {
    expect(nextHere(first, fix(1.5, 8, NOW + 1000), live)).toBe(first);
    expect(nextHere(first, fix(2.5, 8, NOW + 1000), live).spot).not.toEqual(first.spot);
  });

  it('follows the accuracy while standing still, in whole meters', () => {
    const better = nextHere(first, fix(1, 4.2), live);
    expect(better).toEqual({ ...first, accuracyM: 5 });
    expect(nextHere(better, fix(1, 4.9), live)).toBe(better);
    expect(nextHere(first, fix(0, -1), live).accuracyM).toBeNull();
  });

  it('adds up small steps, so a slow walk still moves the dot', () => {
    let here: Here = first;
    for (let north = 1; north <= 10; north++) here = nextHere(here, fix(north), live);
    expect(here.spot[1]).toBeCloseTo(10 + 10 * PER_METER, 5);
  });
});

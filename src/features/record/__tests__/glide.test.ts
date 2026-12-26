import type { LngLat } from '@maplibre/maplibre-react-native';

import type { PathPoint } from '@/db/track-points';

import { type DotSpot, dotTarget, type Glide, glideAt, nextGlide, settledCount } from '../glide';
import type { Here } from '../gps-fix';

const START = 1_700_000_000_000;
const PER_METER = 1 / 111_195;

/** Meters north of a made-up place. */
const spot = (north: number): LngLat => [20, 10 + north * PER_METER];
const metersOf = ([, lat]: LngLat) => (lat - 10) / PER_METER;
const point = (seconds: number, north: number): PathPoint => ({
  recordedAt: START + seconds * 1000,
  lat: spot(north)[1],
  lng: 20,
});
const here = (seconds: number, north: number, accuracyM: number | null = 5): Here => ({
  spot: spot(north),
  at: START + seconds * 1000,
  accuracyM,
});
const endOf = (path: PathPoint[]): DotSpot => ({
  spot: [path.at(-1)!.lng, path.at(-1)!.lat],
  lineAt: path.at(-1)!.recordedAt,
});

describe('dotTarget', () => {
  const path = [point(0, 0), point(5, 6), point(10, 12)];

  it("is the phone's place before Start and while paused", () => {
    expect(dotTarget({ recording: false, path: [], here: here(0, 3) })).toEqual({
      spot: spot(3),
      lineAt: null,
    });
    expect(dotTarget({ recording: false, path, here: here(11, 14) })?.lineAt).toBeNull();
  });

  it("is the line's end while recording", () => {
    expect(dotTarget({ recording: true, path, here: here(12, 16) })).toEqual(endOf(path));
    // Also after a rest: the phone is still near it.
    expect(dotTarget({ recording: true, path, here: here(600, 20) })).toEqual(endOf(path));
  });

  it('is the phone again when the line has stopped growing', () => {
    expect(dotTarget({ recording: true, path, here: here(40, 45) })?.spot).toEqual(spot(45));
    // Just a moment later the line may only be late, as after a fast stretch.
    expect(dotTarget({ recording: true, path, here: here(15, 45) })).toEqual(endOf(path));
    // A poor fix doesn't prove the phone moved.
    expect(dotTarget({ recording: true, path, here: here(40, 45, 60) })).toEqual(endOf(path));
  });

  it('makes do with what is known', () => {
    expect(dotTarget({ recording: true, path: [], here: null })).toBeNull();
    expect(dotTarget({ recording: true, path: [], here: here(0, 1) })?.spot).toEqual(spot(1));
    expect(dotTarget({ recording: false, path, here: null })).toEqual(endOf(path));
  });
});

describe('gliding between places off the line', () => {
  const to = (north: number): DotSpot => ({ spot: spot(north), lineAt: null });
  const go = (glide: Glide | null, north: number, now: number, still = false) =>
    nextGlide(glide, to(north), [], { now, still });

  it('goes straight to the first place', () => {
    expect(glideAt(go(null, 5, 1000), 1000).spot).toEqual(spot(5));
  });

  it('takes as long as the last update took to come, at a steady speed', () => {
    const glide = go(go(null, 0, 1000), 4, 3000);
    expect(glide.durationMs).toBe(2000);
    const shown = [3000, 3500, 4000, 5000, 9000].map((now) => metersOf(glideAt(glide, now).spot));
    [0, 1, 2, 4, 4].forEach((meters, i) => expect(shown[i]).toBeCloseTo(meters, 3));
  });

  it('is never very short or long', () => {
    expect(go(go(null, 0, 1000), 4, 1010).durationMs).toBe(300);
    expect(go(go(null, 0, 1000), 4, 60_000).durationMs).toBe(6000);
  });

  it('sets off from where it is shown when the next place comes early', () => {
    const second = go(go(go(null, 0, 0), 4, 2000), 10, 3000);
    expect(metersOf(second.from)).toBeCloseTo(2, 3);
    expect(metersOf(glideAt(second, 3000).spot)).toBeCloseTo(2, 3);
  });

  it('keeps the same glide for the same place', () => {
    const glide = go(go(null, 0, 0), 4, 2000);
    expect(go(glide, 4, 2500)).toBe(glide);
  });

  it('goes straight there after a big jump, or when motion is not wanted', () => {
    const first = go(null, 0, 0);
    expect(go(first, 101, 2000).durationMs).toBe(0);
    expect(go(first, 99, 2000).durationMs).toBe(2000);
    expect(go(first, 4, 2000, true).durationMs).toBe(0);
  });

  it('takes the short way over the 180° line', () => {
    const at = (lng: number): DotSpot => ({ spot: [lng, 0], lineAt: null });
    const first = nextGlide(null, at(179.9999), [], { now: 0, still: false });
    const glide = nextGlide(first, at(-179.9997), [], { now: 1000, still: false });
    expect(glideAt(glide, 1500).spot[0]).toBeCloseTo(-179.9999, 6);
  });
});

describe('gliding along the line', () => {
  const walk = [point(0, 0), point(5, 6), point(10, 12)];
  const go = (glide: Glide | null, path: PathPoint[], now: number) =>
    nextGlide(glide, endOf(path), path, { now, still: false });
  const resting = go(null, walk, 0);

  it('draws the whole line while the dot rests on its end', () => {
    expect(settledCount(walk, resting.lineFrom)).toBe(3);
  });

  it('draws the line only up to where the dot was, and lets the rest grow with it', () => {
    const longer = [...walk, point(15, 18)];
    // Also in the moment before the glide has started.
    expect(settledCount(longer, resting.lineFrom)).toBe(3);
    const glide = go(resting, longer, 3000);
    expect(settledCount(longer, glide.lineFrom)).toBe(3);
    expect(metersOf(glideAt(glide, 4500).spot)).toBeCloseTo(15, 3);
  });

  it('passes each point when several come at once', () => {
    const longer = [...walk, point(15, 18), point(20, 24)];
    const glide = go(resting, longer, 3000);
    expect(glideAt(glide, 4000).passed).toHaveLength(0);
    expect(glideAt(glide, 5000)).toMatchObject({
      passed: [spot(18)],
      lineAt: START + 15_000,
    });
    expect(glideAt(glide, 6000)).toMatchObject({ ...endOf(longer), passed: [spot(18)] });
  });

  it('never draws past a dot that was still on its way', () => {
    const second = [...walk, point(15, 18)];
    const third = [...second, point(20, 24)];
    const glide = go(go(resting, second, 3000), third, 4500); // halfway to 18
    expect(settledCount(third, glide.lineFrom)).toBe(3);
    expect(glide.to).toHaveLength(2);
    expect(metersOf(glide.from)).toBeCloseTo(15, 3);
  });

  it('copes when the last point is left out of the next line', () => {
    // The shared rules drop a last point that is too close once there's a newer one.
    const next = [point(0, 0), point(5, 6), point(15, 14)];
    const glide = go(resting, next, 3000);
    expect(settledCount(next, glide.lineFrom)).toBe(2);
    expect(metersOf(glideAt(glide, 4500).spot)).toBeCloseTo(13, 3);
  });

  it('draws the whole line while the dot comes from, or goes, somewhere else', () => {
    const away = nextGlide(resting, { spot: spot(40), lineAt: null }, walk, {
      now: 3000,
      still: false,
    });
    expect(settledCount(walk, away.lineFrom)).toBe(3);
    const back = go(away, [...walk, point(60, 50)], 9000);
    expect(back.lineFrom).toBeNull();
    // Once there, it is on the line again.
    expect(glideAt(back, 99_000).lineAt).toBe(START + 60_000);
  });

  it('draws the whole line of another hike', () => {
    expect(settledCount([point(500, 0), point(505, 6)], START)).toBe(2);
  });
});

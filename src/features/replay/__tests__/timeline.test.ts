import {
  BREAK_MS,
  buildReplay,
  GAP_MS,
  MAX_POINTS,
  momentAt,
  REPLAY_MS,
  type Replay,
  routeLines,
  type Spot,
  spotsAlong,
  type Totals,
  WALK_END,
  WALK_START,
  walkedLines,
  withHeights,
} from '../timeline';

const METER = 1 / 110_574; // degrees of latitude near the equator
const HOUR = 3_600_000;

/** A spot this many meters north, with its minute and height when given. */
const at = (north: number, minute?: number | null, altitudeM?: number): Spot => ({
  lng: 121,
  lat: north * METER,
  time: minute == null ? null : HOUR + minute * 60_000,
  altitudeM,
});
const NO_TOTALS: Totals = { distanceM: null, climbM: null, movingTimeS: null };
const TOTALS: Totals = { distanceM: 5000, climbM: 300, movingTimeS: 3600 };
const steady = (pieces: Spot[][], totals = TOTALS) => buildReplay(pieces, { timed: false, totals });
const own = (piece: Spot[], totals = TOTALS) => buildReplay([piece], { timed: true, totals })!;
/** How many ms of the replay pass between two points of the plan. */
const msBetween = (replay: Replay, from: number, to: number) =>
  (replay.points[to].at - replay.points[from].at) * REPLAY_MS;
const middle = (WALK_START + WALK_END) / 2;

describe('buildReplay', () => {
  it('has nothing to play without a route that goes somewhere', () => {
    expect(steady([])).toBeNull();
    expect(steady([[]])).toBeNull();
    expect(steady([[at(0)]])).toBeNull();
    expect(steady([[at(5), at(5), at(5)]])).toBeNull();
    expect(steady([[{ lng: NaN, lat: 1 }, at(3)]])).toBeNull();
  });

  it('walks in the same part of the replay whatever the length', () => {
    for (const meters of [20, 5000, 90_000]) {
      const { points } = steady([[at(0), at(meters / 2), at(meters)]])!;
      expect(points[0].at).toBe(WALK_START);
      expect(points[points.length - 1].at).toBe(WALK_END);
    }
  });

  it("keeps the hiker's own pace: a slow half takes longer", () => {
    // 1 km in 10 minutes, then 1 km in 30.
    const replay = own([at(0, 0), at(1000, 10), at(2000, 40)]);
    expect(msBetween(replay, 1, 2)).toBeCloseTo(3 * msBetween(replay, 0, 1), 3);
  });

  it('cuts a long break to at most a second', () => {
    // Walks 30 minutes, rests two hours, walks 30 more.
    const replay = own([at(0, 0), at(2000, 30), at(2000, 150), at(4000, 180)]);
    expect(msBetween(replay, 1, 2)).toBeCloseTo(BREAK_MS, 3);
    expect(msBetween(replay, 0, 1)).toBeCloseTo(msBetween(replay, 2, 3), 3);
  });

  it('also cuts a pause after which the hiker had moved a little', () => {
    const replay = own([at(0, 0), at(2000, 30), at(2050, 150), at(4000, 180)]);
    expect(msBetween(replay, 1, 2)).toBeCloseTo(BREAK_MS, 3);
  });

  it('keeps a short break as short as it was', () => {
    // Two minutes of 62: about its own share, well under a second.
    const replay = own([at(0, 0), at(2000, 30), at(2000, 32), at(4000, 62)]);
    expect(msBetween(replay, 1, 2)).toBeLessThan(BREAK_MS);
    expect(msBetween(replay, 1, 2)).toBeGreaterThan(500);
  });

  it('still mostly walks on a hike full of breaks', () => {
    const spots = Array.from({ length: 100 }, (_, i) => [
      at(i * 1000, i * 60),
      at(i * 1000, i * 60 + 45),
    ]).flat();
    const replay = own(spots);
    let resting = 0;
    for (let i = 1; i < replay.points.length; i++) {
      if (replay.points[i].alongM === replay.points[i - 1].alongM) {
        resting += msBetween(replay, i - 1, i);
      }
    }
    expect(resting).toBeGreaterThan(1000);
    expect(resting).toBeLessThan(REPLAY_MS * 0.25);
  });

  it('goes at a steady speed when the whole hike looks like one rest', () => {
    const { points } = own([at(0, 0), at(100, 60), at(300, 400)]);
    expect(points[1].at).toBeCloseTo(WALK_START + (WALK_END - WALK_START) / 3, 6);
    expect(points[2].movingS).toBeNull();
  });

  it("ignores times unless told it is the hiker's own hike", () => {
    const spots = [at(0, 0), at(1000, 5), at(1000, 500), at(2000, 560)];
    const replay = steady([spots])!;
    // Steady: halfway along at half the walk, whatever the times say.
    expect(replay.points[1].at).toBeCloseTo(middle, 6);
    expect(replay.points[2].at).toBeCloseTo(middle, 6);
    expect(replay.points.every((p) => p.movingS === null)).toBe(true);
    expect(replay).toEqual(steady([spots.map((s) => ({ ...s, time: null }))]));
  });

  it('counts time spent moving, not resting, up to the saved total', () => {
    const replay = own([at(0, 0), at(1000, 20), at(1000, 80), at(2000, 100)]);
    expect(replay.points.map((p) => p.movingS)).toEqual([0, 1800, 1800, 3600]);
  });

  it('copes with times missing, repeated or going backwards', () => {
    for (const minutes of [
      [0, null, 20, 30],
      [0, 20, 10, 30],
      [0, 10, 10, 30],
      [null, 10, 20, null],
      [0, 0, 0, 30],
    ]) {
      const { points } = own(minutes.map((m, i) => at(i * 500, m)));
      const ats = points.map((p) => p.at);
      expect(ats).toEqual([...ats].sort((a, b) => a - b));
      expect(ats[0]).toBe(WALK_START);
      expect(ats[3]).toBe(WALK_END);
      // Never there in no time at all.
      expect(new Set(ats).size).toBe(4);
    }
  });

  it('goes at a steady speed without two different times', () => {
    for (const minutes of [
      [null, null, null],
      [5, null, null],
      [5, 5, 5],
    ]) {
      const { points } = own(minutes.map((m, i) => at(i * 500, m)));
      expect(points[1].at).toBeCloseTo(middle, 6);
      expect(points[2].movingS).toBeNull();
    }
  });

  it('ends exactly on the saved numbers, however the drawn route measures', () => {
    const replay = own([at(0, 0, 100), at(1000, 20, 350), at(2000, 40, 180)], {
      distanceM: 2345.67,
      climbM: 412,
      movingTimeS: 2222,
    });
    for (const progress of [WALK_END, 0.95, 1]) {
      expect(momentAt(replay, progress)).toMatchObject({
        distanceM: 2345.67,
        climbM: 412,
        movingS: 2222,
        heightM: 180,
      });
    }
    expect(momentAt(replay, 0)).toMatchObject({ distanceM: 0, climbM: 0, movingS: 0, heightM: 100 });
    // Halfway along the drawn route is halfway to the saved distance.
    expect(momentAt(replay, middle).distanceM).toBeCloseTo(2345.67 / 2, 3);
    // All the climbing was in the first half.
    expect(momentAt(replay, middle).climbM).toBeCloseTo(412, 6);
  });

  it('leaves out numbers it does not know', () => {
    const replay = own([at(0, 0, 100), at(1000, 20, 300)], NO_TOTALS);
    expect(momentAt(replay, 1)).toMatchObject({ distanceM: null, climbM: null, movingS: null });
    const flat = steady([[at(0), at(1000)]])!;
    expect(momentAt(flat, 1)).toMatchObject({ distanceM: 5000, heightM: null, climbM: null });
  });

  it('fills in a height missing between two others', () => {
    const replay = own([at(0, 0, 100), at(500, 10), at(1000, 20, 300)]);
    expect(replay.points[1].heightM).toBeCloseTo(200, 6);
    // One height says nothing about the rest.
    expect(own([at(0, 0, 100), at(500, 10)]).points[0].heightM).toBeNull();
  });

  it('stays one short line across longitude 180', () => {
    const replay = steady([
      [
        { lng: 179.99, lat: 0 },
        { lng: -179.99, lat: 0 },
      ],
      [
        { lng: -179.98, lat: 0 },
        { lng: 179.98, lat: 0 },
      ],
    ])!;
    expect(replay.points.map((p) => +p.lng.toFixed(2))).toEqual([179.99, 180.01, 180.02, 179.98]);
    expect(replay.points[3].alongM).toBeLessThan(10_000);
  });

  it('thins a very long hike, keeping its shape, ends, breaks and pace', () => {
    // 20,000 points: a zigzag with a rest in the middle.
    const spots: Spot[] = Array.from({ length: 20_000 }, (_, i) => ({
      lng: 121 + 0.002 * Math.sin(i / 150),
      lat: i * 2 * METER,
      time: i * 2000 + (i >= 10_000 ? 5 * HOUR : 0),
      altitudeM: 100 + i / 20,
    }));
    const { points } = own(spots);
    expect(points.length).toBeLessThanOrEqual(MAX_POINTS);
    expect(points.length).toBeGreaterThan(300);
    expect(points[points.length - 1]).toMatchObject({ distanceM: 5000, movingS: 3600 });
    const rest = points.findIndex((p) => Math.abs(p.lat - 9999 * 2 * METER) < 1e-9);
    expect((points[rest + 1].at - points[rest].at) * REPLAY_MS).toBeCloseTo(BREAK_MS, 0);
    // Every left-out point is still close to the thinned line.
    let n = 0;
    for (const spot of spots) {
      while (points[n + 1].lat < spot.lat) n++;
      const [a, b] = [points[n], points[n + 1]];
      const lng = a.lng + ((b.lng - a.lng) * (spot.lat - a.lat)) / (b.lat - a.lat);
      expect(Math.abs(lng - spot.lng) / METER).toBeLessThan(20);
    }
  });
});

describe('a route in pieces', () => {
  const pieces = [
    [at(0), at(1000)],
    [at(3000), at(4000)],
  ];
  const replay = steady(pieces)!;
  const gapStart = replay.points[1].at;
  const gapEnd = replay.points[2].at;

  it('counts nothing for the hidden stretch and crosses it quickly', () => {
    expect(replay.points.map((p) => Math.round(p.distanceM!))).toEqual([0, 2500, 2500, 5000]);
    expect((gapEnd - gapStart) * REPLAY_MS).toBeCloseTo(GAP_MS, 3);
  });

  it('never draws a line across it', () => {
    expect(routeLines(replay)).toEqual(pieces.map((piece) => piece.map((s) => [s.lng, s.lat])));
    for (let progress = 0; progress <= 1; progress += 0.005) {
      for (const line of walkedLines(replay, momentAt(replay, progress))) {
        const norths = line.map(([, lat]) => lat / METER);
        const first = norths.every((n) => n <= 1000.01);
        const second = norths.every((n) => n >= 2999.99);
        expect(first || second).toBe(true);
        expect(line.length).toBeGreaterThan(1);
      }
    }
  });

  it('fades the dot out and in, never showing it on the hidden stretch', () => {
    const seen: number[] = [];
    for (let k = 0; k <= 1; k += 0.02) {
      const { dot, distanceM } = momentAt(replay, gapStart + (gapEnd - gapStart) * k);
      const north = Math.round(dot.lat / METER);
      expect([1000, 3000]).toContain(north);
      expect(distanceM).toBeCloseTo(2500, 3);
      seen.push(dot.opacity);
    }
    expect(seen[0]).toBeCloseTo(1, 1);
    expect(seen[25]).toBe(0);
    expect(seen[seen.length - 1]).toBeGreaterThan(0.9);
  });

  it('moves the camera across', () => {
    const { focus } = momentAt(replay, (gapStart + gapEnd) / 2);
    expect(focus.lat / METER).toBeCloseTo(2000, 0);
  });
});

describe('momentAt', () => {
  const replay = steady([[at(0), at(1000), at(4000)]])!;

  it('waits at the start and the end', () => {
    expect(momentAt(replay, 0).dot).toEqual(momentAt(replay, WALK_START).dot);
    expect(momentAt(replay, 1).dot).toEqual(momentAt(replay, WALK_END).dot);
    expect(momentAt(replay, -1).distanceM).toBe(0);
  });

  it('never goes back in distance', () => {
    let last = -1;
    for (let progress = 0; progress <= 1; progress += 0.001) {
      const { distanceM } = momentAt(replay, progress);
      expect(distanceM!).toBeGreaterThanOrEqual(last);
      last = distanceM!;
    }
    expect(last).toBe(5000);
  });
});

describe('heights from the map', () => {
  const replay = steady([[at(0), at(1000), at(2000)]])!;

  it('fill in the height and the climb, ending on the saved climb', () => {
    const filled = withHeights(replay, [100, 200, 150]);
    expect(filled.points.map((p) => Math.round(p.heightM!))).toEqual([100, 200, 150]);
    expect(filled.points.map((p) => p.climbM)).toEqual([0, 300, 300]);
  });

  it('spread the climb out when the map shows none', () => {
    expect(withHeights(replay, [5, 5]).points.map((p) => Math.round(p.climbM!))).toEqual([
      0, 150, 300,
    ]);
  });

  it('do not replace the heights the hike has', () => {
    const recorded = own([at(0, 0, 100), at(1000, 20, 300)]);
    expect(withHeights(recorded, [1, 2, 3])).toBe(recorded);
  });

  it('change nothing without a saved climb or enough heights', () => {
    const noClimb = steady([[at(0), at(1000)]], NO_TOTALS)!;
    expect(withHeights(noClimb, [100, 200]).points[1]).toMatchObject({
      heightM: 200,
      climbM: null,
    });
    expect(withHeights(replay, [])).toBe(replay);
  });

  it('are looked up at equal steps along the route', () => {
    const norths = spotsAlong(replay, 5).map((s) => Math.round(s.lat / METER));
    expect(norths).toEqual([0, 500, 1000, 1500, 2000]);
  });
});

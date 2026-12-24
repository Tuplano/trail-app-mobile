import { cameraAt, followZoom, overviewOf } from '../replay-camera';
import { buildReplay, momentAt } from '../timeline';

const VIEW = { width: 390, height: 760, top: 90, bottom: 200 };
const TOTALS = { distanceM: null, climbM: null, movingTimeS: null };
/** A straight walk north of this many degrees. */
const walk = (degrees: number, lng = 121) =>
  buildReplay(
    [
      [
        { lng, lat: 14 },
        { lng, lat: 14 + degrees / 2 },
        { lng, lat: 14 + degrees },
      ],
    ],
    { timed: false, totals: TOTALS },
  )!;

describe('the replay camera', () => {
  const replay = walk(0.05);
  const overview = overviewOf(replay, VIEW);

  it('starts and ends on the whole route', () => {
    for (const progress of [0, 1]) {
      const camera = cameraAt(replay, overview, progress);
      expect(camera.center[0]).toBeCloseTo(121, 6);
      expect(camera.center[1]).toBeCloseTo(14.025, 6);
      expect(camera.zoom).toBeCloseTo(overview.zoom, 6);
    }
  });

  it('fits the route between the title and the controls', () => {
    const metersPerPoint =
      (40_075_016 * Math.cos((14 * Math.PI) / 180)) / (512 * 2 ** overview.zoom);
    expect((0.05 * 111_195) / metersPerPoint).toBeLessThan(390);
    // On a wide, low screen the height is what counts.
    expect(overviewOf(replay, { ...VIEW, width: 900, height: 420 }).zoom).toBeLessThan(
      overview.zoom,
    );
  });

  it('stays close to the dot in between, and turns slowly', () => {
    const camera = cameraAt(replay, overview, 0.5);
    const { dot } = momentAt(replay, 0.5);
    expect(camera.center[1]).toBeCloseTo(dot.lat, 3);
    expect(camera.zoom).toBeCloseTo(followZoom(replay), 6);
    let last = cameraAt(replay, overview, 0);
    for (let progress = 0.001; progress <= 1; progress += 0.001) {
      const next = cameraAt(replay, overview, progress);
      expect(next.bearing - last.bearing).toBeLessThan(0.3);
      expect(Math.abs(next.zoom - last.zoom)).toBeLessThan(0.05);
      last = next;
    }
  });

  it('does not turn when the phone asks for less motion', () => {
    for (const progress of [0, 0.3, 0.8]) {
      expect(cameraAt(replay, overview, progress, { turning: false }).bearing).toBe(0);
    }
  });

  it('looks straight down on the simple map', () => {
    expect(cameraAt(replay, overview, 0.5, { tilted: false }).pitch).toBe(0);
  });

  it('follows a long hike from further away, within limits', () => {
    expect(followZoom(walk(0.5))).toBeLessThan(followZoom(replay));
    expect(followZoom(walk(8))).toBe(11.5);
    expect(followZoom(walk(0.0005))).toBe(16);
    // A tiny walk still shows some of what is around it.
    expect(overviewOf(walk(0.00001), VIEW).zoom).toBeLessThanOrEqual(16);
  });

  it('stays put across longitude 180', () => {
    const across = buildReplay(
      [
        [
          { lng: 179.98, lat: 0 },
          { lng: -179.98, lat: 0 },
        ],
      ],
      { timed: false, totals: TOTALS },
    )!;
    expect(overviewOf(across, VIEW).center[0]).toBeCloseTo(180, 6);
    expect(cameraAt(across, overviewOf(across, VIEW), 0.47).center[0]).toBeCloseTo(180, 1);
  });
});

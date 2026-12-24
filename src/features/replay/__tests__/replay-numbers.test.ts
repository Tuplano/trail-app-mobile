import { replayNumbers, replaySubtitle } from '../replay-numbers';
import { buildReplay, momentAt } from '../timeline';

const moment = {
  distanceM: 5234,
  heightM: 1020,
  climbM: 319,
  movingS: 3723,
  dot: { lng: 0, lat: 0, opacity: 1 },
  focus: { lng: 0, lat: 0 },
  index: 0,
};

describe('replayNumbers', () => {
  it("uses the hiker's units", () => {
    const read = (units: 'metric' | 'imperial') =>
      replayNumbers(moment, units).map((n) => `${n.value} ${n.label}`);
    expect(read('metric')).toEqual(['5.23 km', '1,020 m high', '319 m climbed']);
    expect(read('imperial')).toEqual(['3.25 mi', '3,346 ft high', '1,047 ft climbed']);
  });

  it('says them in words for screen readers', () => {
    expect(replayNumbers(moment, 'metric').map((n) => n.spoken)).toEqual([
      '5.23 kilometers',
      '1,020 meters high',
      '319 meters climbed',
    ]);
  });

  it('leaves out what is not known', () => {
    const numbers = replayNumbers({ ...moment, heightM: null, climbM: null }, 'metric');
    expect(numbers.map((n) => n.key)).toEqual(['distance']);
  });
});

describe('replaySubtitle', () => {
  it('shows time only for your own hike', () => {
    expect(replaySubtitle(moment, null)).toBe('1:02:03 moving');
    expect(replaySubtitle({ ...moment, movingS: null }, null)).toBeNull();
    expect(replaySubtitle(moment, 'Ana')).toBe('by Ana');
  });

  it("has no time to show for someone else's", () => {
    const replay = buildReplay(
      [
        [
          { lng: 0, lat: 0, time: 0 },
          { lng: 0, lat: 1, time: 1e6 },
        ],
      ],
      { timed: false, totals: { distanceM: 1, climbM: 1, movingTimeS: 100 } },
    )!;
    expect(momentAt(replay, 1).movingS).toBeNull();
  });
});

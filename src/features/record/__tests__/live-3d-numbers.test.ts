import { live3DNumbers } from '../live-3d-numbers';

const stats = { distanceM: 3210, elevationGainM: 245 };
const shown = (...args: Parameters<typeof live3DNumbers>) =>
  live3DNumbers(...args).map((n) => `${n.value} ${n.label}`);

describe('live3DNumbers', () => {
  it('shows only the height before Start', () => {
    expect(shown(2922.4, null, 'metric')).toEqual(['2,922 m high']);
  });

  it('adds distance and climb to a hike in progress', () => {
    expect(shown(2922.4, stats, 'metric')).toEqual(['3.21 km', '2,922 m high', '245 m climbed']);
  });

  it('shows a dash in the same place while the height is unknown', () => {
    expect(shown(null, null, 'metric')).toEqual(['– m high']);
    expect(shown(null, stats, 'imperial')).toEqual(['1.99 mi', '– ft high', '804 ft climbed']);
    expect(live3DNumbers(null, null, 'metric')[0].spoken).toBe('height not known yet');
  });

  it("uses the hiker's units", () => {
    expect(shown(1000, null, 'imperial')).toEqual(['3,281 ft high']);
  });

  it('shows sea level as a height, not as unknown', () => {
    expect(shown(0, null, 'metric')).toEqual(['0 m high']);
  });
});

import { fourNumbers, journey } from '../journey';

const stop = (step: number, title: string | null, threshold: number) => ({
  step,
  title,
  threshold,
});

const ladder = [
  stop(1, 'Cubao', 9_000),
  stop(2, 'Calamba', 46_000),
  stop(3, 'Baler', 145_000),
  stop(4, 'Sagada', 278_000),
  stop(5, 'Cebu', 570_000),
];

const at = (value: number, current: number | null, next: number) => ({
  metric: 'distance' as const,
  value,
  current: current === null ? null : ladder[current - 1],
  next: ladder[next - 1],
});

describe('journey', () => {
  it('shows the last stop reached, the next, and the one after', () => {
    const road = journey(at(186_000, 3, 4), ladder, 'metric');
    expect(road.stops.map((s) => [s.name, s.amount, s.reached])).toEqual([
      ['Baler', '145 km', true],
      ['Sagada', '278 km', false],
      ['Cebu', '570 km', false],
    ]);
    expect(road.value).toBe('186 km');
    expect(road.sentence).toBe('92 km until you’ve walked from Manila to Sagada');
    // Past the first dot, not yet at the second.
    expect(road.fill).toBeGreaterThan(road.stops[0].x);
    expect(road.fill).toBeLessThan(road.stops[1].x);
  });

  it('reaches a dot exactly when that stop is reached', () => {
    const road = journey(at(145_000, 3, 4), ladder, 'metric');
    expect(road.fill).toBeCloseTo(road.stops[0].x);
  });

  it('starts a new hiker at the beginning of the line', () => {
    const road = journey(at(0, null, 1), ladder, 'metric');
    expect(road.stops.map((s) => [s.name, s.reached])).toEqual([
      ['Cubao', false],
      ['Calamba', false],
    ]);
    expect(road.fill).toBe(0);
    expect(road.value).toBe('0 km');
    expect(road.stops[road.stops.length - 1].x).toBe(1);
  });

  it('goes on in numbers past the last named stop', () => {
    const far = {
      metric: 'distance' as const,
      value: 4_100_000,
      current: stop(9, 'Everest Base Camp', 3_820_000),
      next: stop(10, null, 4_820_000),
    };
    const road = journey(far, [far.current, far.next], 'metric');
    expect(road.stops.map((s) => [s.name, s.amount, s.reached])).toEqual([
      ['Everest Base Camp', '3,820 km', true],
      ['4,820 km', '', false],
    ]);
    expect(road.fill).toBeGreaterThan(road.stops[0].x);
    expect(road.fill).toBeLessThan(1);
  });

  it('makes do with two stops until the ladder loads', () => {
    const road = journey(at(186_000, 3, 4), undefined, 'metric');
    expect(road.stops.map((s) => [s.name, s.x])).toEqual([
      ['Baler', 0.25],
      ['Sagada', 1],
    ]);
  });
});

describe('fourNumbers', () => {
  const tracks = [
    { code: 'cells', metric: 'cells' as const, value: 1_296 },
    { code: 'distance', metric: 'distance' as const, value: 5 },
    { code: 'hikes', metric: 'hikes' as const, value: 1 },
    { code: 'summits', metric: 'summits' as const, value: 3 },
    { code: 'consistency', metric: 'active_weeks' as const, value: 17 },
  ];

  it('gives hikes, weeks out, peaks and new places, in that order', () => {
    expect(fourNumbers(tracks)).toEqual([
      { code: 'hikes', value: '1', label: 'hike' },
      { code: 'consistency', value: '17', label: 'weeks out' },
      { code: 'summits', value: '3', label: 'peaks' },
      { code: 'cells', value: '1,296', label: 'new places' },
    ]);
  });

  it('leaves out a track the server does not have', () => {
    expect(fourNumbers(tracks.slice(0, 2)).map((n) => n.code)).toEqual(['cells']);
  });
});

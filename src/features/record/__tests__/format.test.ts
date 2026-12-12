import {
  climbUnit,
  distanceUnit,
  formatClimb,
  formatClock,
  formatDistance,
  formatDuration,
  formatLength,
  formatPace,
  paceUnit,
} from '../format';

describe('formatDuration', () => {
  it('shows m:ss under an hour and h:mm:ss after', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(59.9)).toBe('0:59');
    expect(formatDuration(754)).toBe('12:34');
    expect(formatDuration(4530)).toBe('1:15:30');
    expect(formatDuration(-5)).toBe('0:00');
  });
});

describe('formatDistance and formatClimb', () => {
  it('rounds for display in metric', () => {
    expect(formatDistance(0, 'metric')).toBe('0.00');
    expect(formatDistance(1234.5, 'metric')).toBe('1.23');
    expect(formatClimb(152.6, 'metric')).toBe('153');
    expect(formatClimb(1020, 'metric')).toBe('1,020');
  });

  it('converts to miles and feet in imperial', () => {
    // 5 km is 3.11 mi; 1,000 m is 3,281 ft.
    expect(formatDistance(5000, 'imperial')).toBe('3.11');
    expect(formatDistance(1609.344, 'imperial')).toBe('1.00');
    expect(formatClimb(1000, 'imperial')).toBe('3,281');
  });

  it('never shows a negative', () => {
    expect(formatDistance(-10, 'imperial')).toBe('0.00');
    expect(formatClimb(-10, 'metric')).toBe('0');
  });
});

describe('units', () => {
  it('names each unit system', () => {
    expect([distanceUnit('metric'), climbUnit('metric'), paceUnit('metric')]).toEqual([
      'km',
      'm',
      '/km',
    ]);
    expect([distanceUnit('imperial'), climbUnit('imperial'), paceUnit('imperial')]).toEqual([
      'mi',
      'ft',
      '/mi',
    ]);
  });

  it('writes short lengths with their unit', () => {
    expect(formatLength(200, 'metric')).toBe('200 m');
    expect(formatLength(200, 'imperial')).toBe('656 ft');
  });
});

describe('formatPace', () => {
  it('is minutes per km of moving time', () => {
    // 2 km in 25 minutes of moving → 12:30 per km.
    expect(formatPace(25 * 60, 2000, 'metric')).toBe('12:30');
  });

  it('is minutes per mile in imperial', () => {
    // 1 mile in 20 minutes of moving → 20:00 per mile.
    expect(formatPace(20 * 60, 1609.344, 'imperial')).toBe('20:00');
  });

  it('shows a dash until there is enough to measure', () => {
    expect(formatPace(60, 50, 'metric')).toBe('–:––');
    expect(formatPace(0, 2000, 'imperial')).toBe('–:––');
  });
});

describe('formatClock', () => {
  it('always shows hours, like a stopwatch', () => {
    expect(formatClock(0)).toBe('0:00:00');
    expect(formatClock(59.9)).toBe('0:00:59');
    expect(formatClock(4530)).toBe('1:15:30');
    expect(formatClock(-3)).toBe('0:00:00');
  });
});

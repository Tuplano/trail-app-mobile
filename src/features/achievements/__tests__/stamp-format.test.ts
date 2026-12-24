import {
  badgeStamp,
  earnedSentence,
  leftSentence,
  leftToDo,
  longDate,
  sortStamps,
  stampDate,
  stampLabel,
  stepStamp,
  unlockStamp,
} from '../stamp-format';

// Local noon, so the day is the same in every time zone.
const FEB_14 = new Date(2026, 1, 14, 12).toISOString();
const MAR_8 = new Date(2026, 2, 8, 12).toISOString();

const badge = (overrides: Partial<Parameters<typeof badgeStamp>[0]> = {}) => ({
  code: 'long_hike_25km',
  name: '25 km in one hike',
  description: 'Hike 25 km in a single hike.',
  type: 'single_hike_distance',
  threshold: 25_000,
  progress: 16_800,
  peak: null,
  unlockedAt: null,
  hikeId: null,
  ...overrides,
});

it('writes dates as they are stamped, and in full', () => {
  expect(stampDate(FEB_14)).toBe('14 FEB 2026');
  expect(longDate(FEB_14)).toBe('14 February 2026');
});

describe('leftToDo', () => {
  const of = (type: string, progress: number | null) => ({ type, progress, peak: null });

  it("says a peak's height, in the hiker's units", () => {
    const peak = { type: 'peak', progress: null, peak: { elevationM: 2954 } };
    expect(leftToDo(peak, 'metric')).toBe('2,954 m');
    expect(leftToDo(peak, 'imperial')).toBe('9,692 ft');
    expect(leftToDo({ ...peak, peak: { elevationM: null } }, 'metric')).toBe('reach the top');
  });

  it('says the best so far, never rounded up to the goal', () => {
    expect(leftToDo(of('single_hike_distance', 16_800), 'metric')).toBe('best 16.8 km');
    expect(leftToDo(of('single_hike_distance', 24_990), 'metric')).toBe('best 24.9 km');
    expect(leftToDo(of('single_hike_distance', 16_800), 'imperial')).toBe('best 10.4 mi');
    expect(leftToDo(of('single_hike_elevation', 420.9), 'metric')).toBe('best 420 m');
    expect(leftToDo(of('max_altitude', 1200), 'metric')).toBe('best 1,200 m');
    expect(leftToDo(of('streak', 3), 'metric')).toBe('best 3 weeks');
  });

  it('says not yet where there is no best', () => {
    expect(leftToDo(of('single_hike_distance', 0), 'metric')).toBe('not yet');
    expect(leftToDo(of('streak', null), 'metric')).toBe('not yet');
    expect(leftToDo(of('sunrise', 1), 'metric')).toBe('not yet');
    expect(leftToDo(of('night_hike', 1), 'metric')).toBe('not yet');
  });
});

it("says what's left as a sentence", () => {
  expect(leftSentence('distance', 'best 16.8 km')).toBe('Your best so far: 16.8 km.');
  expect(leftSentence('peak', '2,954 m')).toBe('Its top is at 2,954 m.');
  expect(leftSentence('peak', 'reach the top')).toBeNull();
  expect(leftSentence('streak', '2 hikes so far')).toBe('2 hikes so far.');
  expect(leftSentence('sunrise', 'not yet')).toBeNull();
  expect(leftSentence('sunrise', '')).toBeNull();
});

describe('badgeStamp', () => {
  it('carries the trail of an earned one, and what is left of one not earned', () => {
    const trail = [
      [0, 0],
      [100, 100],
    ];
    expect(badgeStamp(badge({ unlockedAt: FEB_14, hikeId: 'h1', trail }), 'metric')).toMatchObject(
      { kind: 'distance', trail, left: '', hikeId: 'h1', unlockedAt: FEB_14 },
    );
    expect(badgeStamp(badge(), 'metric')).toMatchObject({
      trail: null,
      left: 'best 16.8 km',
      about: 'Hike 25 km in a single hike.',
    });
  });
});

describe('stepStamp', () => {
  const track = { code: 'climb', metric: 'climb' as const, value: 9_240 };

  it('is the place, with the day it was reached', () => {
    const step = { step: 3, title: 'Everest', threshold: 8_849, unlockedAt: FEB_14, hikeId: 'h1' };
    expect(stepStamp(track, step, 'metric')).toMatchObject({
      kind: 'track',
      code: 'climb:3',
      name: 'Everest',
      unlockedAt: FEB_14,
      hikeId: 'h1',
      left: '',
    });
  });

  it('says how far off a stop ahead still is', () => {
    const step = { step: 4, title: 'Apo 5 times', threshold: 14_770 };
    expect(stepStamp(track, step, 'metric')).toMatchObject({
      unlockedAt: null,
      trail: null,
      left: '5,530 m to go',
    });
  });
});

describe('unlockStamp', () => {
  const step = { step: 4, title: 'Sagada', name: 'Sagada', threshold: 278_000 };
  const unlock = {
    kind: 'track_step' as const,
    code: 'distance',
    name: 'Distance: Sagada',
    step,
    unlockedAt: FEB_14,
    hikeId: 'h1',
  };
  const tracks = [{ code: 'distance', metric: 'distance' as const }];

  it('names a stop after its place, or its number in the hiker’s units', () => {
    expect(unlockStamp(unlock, 'metric', { tracks }).name).toBe('Sagada');
    const unnamed = { ...unlock, step: { ...step, title: null, name: '4,820 km' } };
    expect(unlockStamp(unnamed, 'imperial', { tracks }).name).toBe('172 mi');
    // Before the tracks load, the server's words serve.
    expect(unlockStamp(unnamed, 'imperial').name).toBe('4,820 km');
  });

  it('takes a badge’s shape from the badge list', () => {
    const feat = { ...unlock, kind: 'feat' as const, code: 'long_hike_15km', step: null };
    const badges = [{ code: 'long_hike_15km', type: 'single_hike_distance' }];
    expect(unlockStamp(feat, 'metric', { badges })).toMatchObject({
      kind: 'distance',
      code: 'long_hike_15km',
      name: 'Distance: Sagada',
      trail: null,
    });
  });
});

it('sorts earned newest first, and leaves the rest as they come', () => {
  const items = [
    { name: 'a', unlockedAt: null },
    { name: 'b', unlockedAt: FEB_14 },
    { name: 'c', unlockedAt: MAR_8 },
    { name: 'd', unlockedAt: null },
    { name: 'e', unlockedAt: MAR_8 },
  ];
  const { earned, unearned } = sortStamps(items);
  expect(earned.map((i) => i.name)).toEqual(['c', 'e', 'b']);
  expect(unearned.map((i) => i.name)).toEqual(['a', 'd']);
});

it('tells a screen reader what a stamp is', () => {
  expect(stampLabel({ name: 'Mount Pulag', unlockedAt: FEB_14, left: '' })).toBe(
    'Mount Pulag stamp, earned 14 February 2026',
  );
  expect(stampLabel({ name: 'Mount Apo', unlockedAt: null, left: '2,954 m' })).toBe(
    'Not earned yet: Mount Apo, 2,954 m',
  );
  expect(stampLabel({ name: 'After dark', unlockedAt: null, left: 'not yet' })).toBe(
    'Not earned yet: After dark',
  );
});

it('says what you did, and when', () => {
  expect(earnedSentence('peak', FEB_14)).toBe('You reached the top on 14 February 2026.');
  expect(earnedSentence('track', FEB_14)).toBe('You got there on 14 February 2026.');
});

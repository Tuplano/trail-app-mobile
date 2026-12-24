import type { BadgeNews } from '../badge-news';
import { newsStamp } from '../news-stamp';

const news = (overrides: Partial<BadgeNews>): BadgeNews => ({
  notificationId: 'n1',
  kind: 'badge',
  code: 'sunrise',
  title: 'New stamp: Saw the sunrise',
  body: 'Be hiking when the sun comes up.',
  step: 0,
  ...overrides,
});

const sunrise = {
  code: 'sunrise',
  name: 'Saw the sunrise',
  description: 'Be hiking when the sun comes up.',
  type: 'sunrise',
  threshold: null,
  progress: null,
  peak: null,
  xp: 150,
  unlockedAt: '2026-02-14T06:00:00Z',
  hikeId: 'h1',
  trail: [
    [0, 0],
    [100, 100],
  ],
};

it('draws a badge from the badge list, trail and bonus xp included', () => {
  const { stamp, xp } = newsStamp(news({}), 'metric', { badges: [sunrise] });
  expect(stamp).toMatchObject({ kind: 'sunrise', name: 'Saw the sunrise', trail: sunrise.trail });
  expect(xp).toBe(150);
});

it('makes do without a trail while the list is missing or old', () => {
  const old = { ...sunrise, unlockedAt: null, trail: null };
  for (const lists of [{}, { badges: [old] }]) {
    const { stamp } = newsStamp(news({}), 'metric', lists);
    expect(stamp).toMatchObject({ kind: 'sunrise', trail: null, hikeId: null });
    expect(stamp.unlockedAt).not.toBeNull();
  }
});

it('draws a new stop from the latest unlocks', () => {
  const stop = news({
    kind: 'rank',
    code: 'distance',
    step: 4,
    title: "You've walked as far as Sagada",
  });
  const tracks = [
    { code: 'distance', name: 'Distance', metric: 'distance' as const, current: { step: 4, xp: 500 } },
  ];
  const recent = [
    {
      kind: 'track_step' as const,
      code: 'distance',
      name: 'Distance: Sagada',
      step: { step: 4, title: 'Sagada', name: 'Sagada', threshold: 278_000 },
      unlockedAt: '2026-02-14T06:00:00Z',
      hikeId: 'h1',
      trail: sunrise.trail,
    },
  ];
  expect(newsStamp(stop, 'metric', { tracks, recent })).toMatchObject({
    stamp: { kind: 'track', name: 'Sagada', trail: sunrise.trail },
    xp: 500,
  });
  expect(newsStamp(stop, 'metric', {}).stamp).toMatchObject({ kind: 'track', trail: null });
});

it('draws a new peak stamp, by its name, before the list has loaded', () => {
  const summit = news({ code: 'summit_abc', title: 'New stamp: Mount Ulap' });
  const { stamp } = newsStamp(summit, 'metric', {});
  expect(stamp).toMatchObject({ kind: 'peak', name: 'Mount Ulap', trail: null });
});

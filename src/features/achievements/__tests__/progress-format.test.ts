import { formatMetric, stepName, trackSentence } from '../progress-format';

describe('formatMetric', () => {
  it('reads distance in km, with a decimal while short', () => {
    expect(formatMetric('distance', 0, 'metric')).toBe('0 km');
    expect(formatMetric('distance', 6_280, 'metric')).toBe('6.2 km');
    expect(formatMetric('distance', 63_007, 'metric')).toBe('63 km');
    expect(formatMetric('distance', 4_000_000, 'metric')).toBe('4,000 km');
  });

  it('reads climb in meters, and counts in hikes and weeks', () => {
    expect(formatMetric('climb', 5_361.7, 'metric')).toBe('5,361 m');
    expect(formatMetric('hikes', 1, 'metric')).toBe('1 hike');
    expect(formatMetric('hikes', 15, 'metric')).toBe('15 hikes');
    expect(formatMetric('active_weeks', 1, 'metric')).toBe('1 week');
    expect(formatMetric('active_weeks', 250, 'metric')).toBe('250 weeks');
    expect(formatMetric('cells', 1, 'metric')).toBe('1 new place');
    expect(formatMetric('cells', 1200, 'metric')).toBe('1,200 new places');
    expect(formatMetric('summits', 1, 'metric')).toBe('1 peak');
    expect(formatMetric('summits', 35, 'metric')).toBe('35 peaks');
  });

  it('reads distance in miles and climb in feet in imperial; counts stay counts', () => {
    expect(formatMetric('distance', 6_280, 'imperial')).toBe('3.9 mi');
    expect(formatMetric('distance', 63_007, 'imperial')).toBe('39 mi');
    expect(formatMetric('climb', 5_361.7, 'imperial')).toBe('17,590 ft');
    expect(formatMetric('hikes', 15, 'imperial')).toBe('15 hikes');
  });
});

describe('stepName', () => {
  it('is the place a stop is named after, in either unit', () => {
    const step = { title: 'Sagada', threshold: 278_000 };
    expect(stepName('distance', step, 'metric')).toBe('Sagada');
    expect(stepName('distance', step, 'imperial')).toBe('Sagada');
  });

  it("is the number in the hiker's units when it has no name", () => {
    const step = { title: null, threshold: 4_820_000 };
    expect(stepName('distance', step, 'metric')).toBe('4,820 km');
    expect(stepName('distance', step, 'imperial')).toBe('2,995 mi');
    expect(stepName('hikes', { title: null, threshold: 1 }, 'metric')).toBe('1 hike');
  });
});

describe('trackSentence', () => {
  const at = (title: string | null, threshold: number) => ({ title, threshold });
  const climb = (value: number, current: ReturnType<typeof at> | null, next: ReturnType<typeof at>) =>
    trackSentence({ metric: 'climb', value, current, next }, 'metric');

  it('measures distance from Manila to the next place', () => {
    const track = {
      metric: 'distance' as const,
      value: 186_000,
      current: at('Baler', 145_000),
      next: at('Sagada', 278_000),
    };
    expect(trackSentence(track, 'metric')).toBe(
      '92 km until you’ve walked from Manila to Sagada',
    );
    expect(trackSentence(track, 'imperial')).toBe(
      '58 mi until you’ve walked from Manila to Sagada',
    );
  });

  it('speaks of the number past the last place, and before any', () => {
    expect(
      trackSentence(
        { metric: 'distance', value: 0, current: null, next: at(null, 4_820_000) },
        'metric',
      ),
    ).toBe('4,820 km until you’ve walked 4,820 km');
    expect(climb(0, null, at('Taal', 311))).toBe('311 m until you’ve climbed as high as Taal');
  });

  it('never says a climb is done before it is', () => {
    expect(climb(310.4, null, at('Taal', 311))).toBe('1 m until you’ve climbed as high as Taal');
  });

  it('says you are higher than a mountain once past it', () => {
    const next = at('Apo 5 times', 14_770);
    expect(climb(9_240, at('Everest', 8_849), next)).toBe('You’ve climbed higher than Everest');
    expect(climb(8_849, at('Everest', 8_849), next)).toBe('You’ve climbed as high as Everest');
  });

  it.each([
    ['Apo 5 times', 'Apo 5 times over'],
    ['Top of the stratosphere', 'to the top of the stratosphere'],
    ['Where shooting stars burn', 'to where shooting stars burn'],
    ['Edge of space', 'to the edge of space'],
    ['Low orbit', 'to low orbit'],
  ])('reads %s as a sentence', (title, phrase) => {
    expect(climb(0, null, at(title, 100))).toBe(`100 m until you’ve climbed ${phrase}`);
  });

  it('counts what is left for the other tracks', () => {
    expect(
      trackSentence({ metric: 'hikes', value: 21, current: null, next: at(null, 30) }, 'metric'),
    ).toBe('9 hikes to go');
  });
});

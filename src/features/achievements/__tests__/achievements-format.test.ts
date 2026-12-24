import {
  FOOTPRINTS,
  GRID_GAP,
  levelView,
  pageStamps,
  profileStats,
  stampCountLabel,
  stampGrid,
} from '../achievements-format';

describe('levelView', () => {
  const gala = { xp: 2440, level: 9, title: 'Gala', levelMinXp: 2000, nextLevelMinXp: 2800 };

  it("heads with the level's title and says what's left", () => {
    expect(levelView({ ...gala, nextTitle: 'Suki ng Bundok' })).toEqual({
      heading: 'Gala',
      level: 'level 9',
      walked: 5,
      toGo: '360 XP to level 10',
      nextTitle: 'Suki ng Bundok',
      label: 'Gala, level 9. 360 XP to level 10, Suki ng Bundok.',
    });
  });

  it('names no title when the next level brings none', () => {
    expect(levelView(gala)).toMatchObject({
      nextTitle: null,
      label: 'Gala, level 9. 360 XP to level 10.',
    });
  });

  it('counts a footprint only once it is walked in full', () => {
    expect(levelView({ ...gala, xp: 2000 }).walked).toBe(0);
    expect(levelView({ ...gala, xp: 2079 }).walked).toBe(0);
    expect(levelView({ ...gala, xp: 2080 }).walked).toBe(1);
    // One xp to go: not all ten yet.
    expect(levelView({ ...gala, xp: 2799 }).walked).toBe(FOOTPRINTS - 1);
  });

  it('falls back to the number when the server sends no title', () => {
    expect(levelView({ ...gala, title: null })).toMatchObject({
      heading: 'Level 9',
      label: 'Level 9. 360 XP to level 10.',
    });
  });

  it("keeps the footprints in bounds when the numbers don't line up", () => {
    // The levels table can be retuned on the server before the next recompute.
    expect(levelView({ ...gala, xp: 9000 }).walked).toBe(FOOTPRINTS);
    expect(levelView({ ...gala, xp: 100 }).walked).toBe(0);
    expect(levelView({ ...gala, nextLevelMinXp: null })).toMatchObject({
      walked: FOOTPRINTS,
      toGo: '2,440 XP',
    });
  });
});

describe('stampCountLabel', () => {
  const earned = { unlockedAt: '2026-11-02T06:00:00Z' };

  it('counts the earned ones only, with no total', () => {
    expect(stampCountLabel([earned, earned, { unlockedAt: null }])).toBe('2 earned');
  });

  it('says so when there are none', () => {
    expect(stampCountLabel([{ unlockedAt: null }])).toBe('None yet');
  });
});

describe('pageStamps', () => {
  const stamps = (n: number) => Array.from({ length: n }, (_, i) => i);

  it.each([
    [0, 12, 0, null],
    [12, 12, 12, null],
    [13, 12, 12, 'Show 1 more stamp'],
    [30, 12, 12, 'Show 12 more stamps'],
    [30, 24, 24, 'Show 6 more stamps'],
    [30, 36, 30, null],
  ])('of %i earned with %i asked for shows %i', (total, shown, count, label) => {
    const page = pageStamps(stamps(total), shown);
    expect(page.items).toEqual(stamps(count));
    expect(page.moreLabel).toBe(label);
  });
});

describe('stampGrid', () => {
  // A row of `columns` stamps of `size` must fit the width, gaps included.
  const used = ({ columns, size }: { columns: number; size: number }) =>
    columns * size + (columns - 1) * GRID_GAP;

  it('has two earned and three unearned to a row on a phone', () => {
    expect(stampGrid(350, 1)).toEqual({
      earned: { columns: 2, size: 169 },
      unearned: { columns: 3, size: 108 },
    });
  });

  it('fits a 320 px phone, the unearned still big enough for their words', () => {
    const grid = stampGrid(280, 1);
    expect(grid.unearned).toEqual({ columns: 3, size: 85 });
    expect(used(grid.earned)).toBeLessThanOrEqual(280);
  });

  it('makes stamps bigger for large fonts, since their words do not scale', () => {
    expect(stampGrid(350, 1.5)).toMatchObject({ unearned: { columns: 2 } });
    expect(stampGrid(350, 2)).toMatchObject({ earned: { columns: 1, size: 280 } });
  });

  it('adds columns rather than giant stamps on a wide screen', () => {
    const grid = stampGrid(1000, 1);
    expect(grid.earned.columns).toBeGreaterThan(2);
    expect(grid.earned.size).toBeLessThanOrEqual(210);
    expect(used(grid.earned)).toBeLessThanOrEqual(1000);
  });
});

describe('profileStats', () => {
  it('shows hikes, whole km and meters climbed, as in the design', () => {
    expect(
      profileStats({ hikeCount: 34, totalDistanceM: 95_870, totalElevationGainM: 11_260.4 }),
    ).toEqual([
      { label: 'HIKES', value: '34' },
      { label: 'KM', value: '95' },
      { label: 'CLIMB · M', value: '11,260' },
    ]);
  });
});

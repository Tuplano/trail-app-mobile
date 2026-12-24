import { formatCount } from '@/features/history/hike-summary';

/** How many footprints a level is walked in. */
export const FOOTPRINTS = 10;

/** The level as the screens show it: "Gala", "level 9", footprints, what's left. */
export type LevelView = {
  heading: string;
  level: string;
  /** How many of the footprints are walked, 0 to 10. */
  walked: number;
  toGo: string;
  /** The next level's title, when that level brings a new one. */
  nextTitle: string | null;
  /** All of it in one sentence, for screen readers. */
  label: string;
};

/**
 * The level from the server's numbers. A footprint counts only once it is
 * walked in full, so all ten never show while there is still xp to go.
 * Levels have no top now; a null next level (an older server) is all walked.
 */
export function levelView(stats: {
  xp: number;
  level: number;
  title?: string | null;
  nextTitle?: string;
  levelMinXp: number;
  nextLevelMinXp: number | null;
}): LevelView {
  const { xp, level, levelMinXp, nextLevelMinXp } = stats;
  const heading = stats.title ?? `Level ${level}`;
  const span = nextLevelMinXp === null ? 0 : nextLevelMinXp - levelMinXp;
  const fraction = span > 0 ? Math.min(1, Math.max(0, (xp - levelMinXp) / span)) : 1;
  const walked = Math.floor(fraction * FOOTPRINTS + 1e-9);
  const toGo =
    nextLevelMinXp === null
      ? `${formatCount(xp)} XP`
      : `${formatCount(Math.max(0, nextLevelMinXp - xp))} XP to level ${level + 1}`;
  const nextTitle = stats.nextTitle ?? null;
  return {
    heading,
    level: `level ${level}`,
    walked,
    toGo,
    nextTitle,
    label: `${stats.title ? `${heading}, level ${level}` : heading}. ${toGo}${
      nextTitle ? `, ${nextTitle}` : ''
    }.`,
  };
}

/**
 * "14 earned", beside the Stamps heading. No "of": every peak reached adds a
 * stamp, so there is no total.
 */
export function stampCountLabel(badges: readonly { unlockedAt: string | null }[]): string {
  const earned = badges.filter((badge) => badge.unlockedAt).length;
  return earned > 0 ? `${formatCount(earned)} earned` : 'None yet';
}

/** How many earned stamps show at first, and how many each "Show more" adds. */
export const STAMPS_PER_PAGE = 12;

/**
 * The first `shown` earned stamps, and what "Show more" would add: its words
 * for screen readers, or null when there is nothing left.
 */
export function pageStamps<T>(
  earned: readonly T[],
  shown: number,
): { items: T[]; moreLabel: string | null } {
  const items = earned.slice(0, shown);
  const more = Math.min(STAMPS_PER_PAGE, earned.length - items.length);
  return {
    items,
    moreLabel: more > 0 ? `Show ${more} more ${more === 1 ? 'stamp' : 'stamps'}` : null,
  };
}

export type StampGrid = {
  earned: { columns: number; size: number };
  unearned: { columns: number; size: number };
};

export const GRID_GAP = 12;

/**
 * How many stamps go in a row, and how wide each is, in `width` of room. Two
 * earned and three not yet on a phone, more on a tablet. Words drawn in a
 * stamp don't grow with the phone's font size, so with large fonts the
 * stamps get bigger instead.
 */
export function stampGrid(width: number, fontScale: number): StampGrid {
  const large = fontScale > 1.3;
  const column = (columns: number, max: number) => ({
    columns,
    size: Math.max(0, Math.min(max, Math.floor((width - GRID_GAP * (columns - 1)) / columns))),
  });
  return {
    earned: column(
      Math.max(fontScale >= 1.6 ? 1 : 2, Math.floor(width / (large ? 280 : 210))),
      large ? 280 : 210,
    ),
    unearned: column(
      Math.max(large ? 2 : 3, Math.floor(width / (large ? 180 : 130))),
      large ? 180 : 130,
    ),
  };
}

/** The design's three profile stats: HIKES, KM, CLIMB · M. */
export function profileStats(stats: {
  hikeCount: number;
  totalDistanceM: number;
  totalElevationGainM: number;
}): { label: string; value: string }[] {
  return [
    { label: 'HIKES', value: formatCount(stats.hikeCount) },
    { label: 'KM', value: formatCount(Math.floor(stats.totalDistanceM / 1000)) },
    { label: 'CLIMB · M', value: formatCount(stats.totalElevationGainM) },
  ];
}

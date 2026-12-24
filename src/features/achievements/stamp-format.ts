import type { Units } from '@/db/settings';
import { formatLength, distanceUnit, toDistance } from '@/features/record/format';

import { formatMetric, type Metric, stepName } from './progress-format';
import { type StampKind, stampKind } from './stamp-shapes';
import type { Trail } from './trail-path';

/** Everything one stamp shows, whether it is a badge or a stop on a track. */
export type StampItem = {
  key: string;
  kind: StampKind;
  /** Picks the lean. */
  code: string;
  name: string;
  /** When the hike that earned it started; null while not earned. */
  unlockedAt: string | null;
  hikeId: string | null;
  trail: Trail | null;
  /** What's left, for one not earned. */
  left: string;
  /** What to do to earn it, in the server's words; empty for a track stop. */
  about: string;
};

type Badge = {
  code: string;
  name: string;
  description: string;
  type: string;
  threshold: number | null;
  progress: number | null;
  peak: { elevationM: number | null } | null;
  unlockedAt: string | null;
  hikeId: string | null;
  trail?: Trail | null;
};

type Unlock = {
  kind: 'track_step' | 'feat';
  code: string;
  name: string;
  step: { step: number; title: string | null; name: string; threshold: number } | null;
  unlockedAt: string;
  hikeId: string | null;
  trail?: Trail | null;
};

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "14 FEB 2026", as stamped: the day in the phone's time zone. */
export function stampDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`.toUpperCase();
}

/** "14 February 2026", for sentences and screen readers. */
export function longDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * What's left, in a few words: the peak's height, or the best so far. Never
 * rounded up, so it can't look reached when it isn't.
 */
export function leftToDo(
  badge: Pick<Badge, 'type' | 'progress' | 'peak'>,
  units: Units,
): string {
  if (badge.type === 'peak') {
    const height = badge.peak?.elevationM;
    return height ? formatLength(height, units) : 'reach the top';
  }
  const best = badge.progress;
  if (!best || badge.type === 'sunrise' || badge.type === 'night_hike') return 'not yet';
  switch (badge.type) {
    case 'single_hike_distance':
      // One decimal: "best 16 km" would hide how close 16.8 is.
      return `best ${Math.floor(toDistance(best, units) * 10 + 1e-6) / 10} ${distanceUnit(units)}`;
    case 'single_hike_elevation':
    case 'max_altitude':
      return `best ${formatMetric('climb', best, units)}`;
    case 'streak':
      return `best ${formatMetric('active_weeks', best, units)}`;
    default: {
      const metric: Metric =
        badge.type === 'total_distance'
          ? 'distance'
          : badge.type === 'total_elevation'
            ? 'climb'
            : 'hikes';
      return `${formatMetric(metric, best, units)} so far`;
    }
  }
}

export function badgeStamp(badge: Badge, units: Units): StampItem {
  const earned = badge.unlockedAt !== null;
  return {
    key: badge.code,
    kind: stampKind(badge.code, badge.type),
    code: badge.code,
    name: badge.name,
    unlockedAt: badge.unlockedAt,
    hikeId: badge.hikeId,
    trail: badge.trail ?? null,
    left: earned ? '' : leftToDo(badge, units),
    about: badge.description,
  };
}

/**
 * The stamp for something just unlocked. A badge takes its shape from the
 * badge list, and a track stop its number's unit from the track; before
 * those load, the code and the server's own name serve.
 */
export function unlockStamp(
  unlock: Unlock,
  units: Units,
  lists: {
    badges?: readonly { code: string; type: string }[];
    tracks?: readonly { code: string; metric: Metric }[];
  } = {},
): StampItem {
  const track = lists.tracks?.find((t) => t.code === unlock.code);
  const step = unlock.step;
  const code = step ? `${unlock.code}:${step.step}` : unlock.code;
  return {
    key: `${unlock.kind}-${code}`,
    kind: step
      ? 'track'
      : stampKind(unlock.code, lists.badges?.find((b) => b.code === unlock.code)?.type),
    code,
    name: step
      ? track
        ? stepName(track.metric, step, units)
        : (step.title ?? step.name)
      : unlock.name,
    unlockedAt: unlock.unlockedAt,
    hikeId: unlock.hikeId,
    trail: unlock.trail ?? null,
    left: '',
    about: '',
  };
}

/** The stamp for a stop on a track: earned, or how far off it still is. */
export function stepStamp(
  track: { code: string; metric: Metric; value: number },
  step: {
    step: number;
    title: string | null;
    threshold: number;
    unlockedAt?: string | null;
    hikeId?: string | null;
    trail?: Trail | null;
  },
  units: Units,
): StampItem {
  const code = `${track.code}:${step.step}`;
  const unlockedAt = step.unlockedAt ?? null;
  const left = Math.max(0, step.threshold - track.value);
  return {
    key: code,
    kind: 'track',
    code,
    name: stepName(track.metric, step, units),
    unlockedAt,
    hikeId: step.hikeId ?? null,
    trail: step.trail ?? null,
    left: unlockedAt ? '' : `${formatMetric(track.metric, left, units, 'up')} to go`,
    about: '',
  };
}

/** Earned newest first; the rest stay in the server's order, easiest first. */
export function sortStamps<T extends { unlockedAt: string | null; name: string }>(
  items: readonly T[],
): { earned: T[]; unearned: T[] } {
  return {
    earned: items
      .filter((item) => item.unlockedAt !== null)
      .sort((a, b) => b.unlockedAt!.localeCompare(a.unlockedAt!) || a.name.localeCompare(b.name)),
    unearned: items.filter((item) => item.unlockedAt === null),
  };
}

/**
 * What's left of one not earned, as a sentence; null when there is nothing to
 * say yet.
 */
export function leftSentence(kind: StampKind, left: string): string | null {
  if (!left || left === 'not yet') return null;
  if (kind === 'peak') return left === 'reach the top' ? null : `Its top is at ${left}.`;
  if (left.startsWith('best ')) return `Your best so far: ${left.slice('best '.length)}.`;
  return `${left}.`;
}

/** What a screen reader says for a stamp. */
export function stampLabel(item: Pick<StampItem, 'name' | 'unlockedAt' | 'left'>): string {
  return item.unlockedAt
    ? `${item.name} stamp, earned ${longDate(item.unlockedAt)}`
    : `Not earned yet: ${item.name}${item.left && item.left !== 'not yet' ? `, ${item.left}` : ''}`;
}

const DID: Record<StampKind, string> = {
  peak: 'You reached the top',
  sunrise: 'You saw the sunrise',
  night: 'You were out after dark',
  distance: 'You walked that far in one hike',
  climb: 'You climbed that much in one hike',
  altitude: 'You got that high',
  streak: 'You kept it up',
  track: 'You got there',
};

/** "You reached the top on 14 February 2026." */
export function earnedSentence(kind: StampKind, unlockedAt: string): string {
  return `${DID[kind]} on ${longDate(unlockedAt)}.`;
}

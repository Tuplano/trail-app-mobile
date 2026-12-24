import type { Units } from '@/db/settings';
import { formatCount } from '@/features/history/hike-summary';
import { climbUnit, distanceUnit, toClimb, toDistance } from '@/features/record/format';

export type Metric = 'distance' | 'climb' | 'hikes' | 'active_weeks' | 'cells' | 'summits';

/**
 * The number alone, in the unit the track is read in: km or mi, m or ft, or
 * a count. The API's values are meters; only the display converts. Rounded
 * down for what you've done, up for what's left, so neither claims more than
 * is true ("86.99 km to go" reads 87 km).
 */
function amount(metric: Metric, value: number, units: Units, round: 'down' | 'up'): string {
  const whole = round === 'up' ? Math.ceil : Math.floor;
  if (metric === 'distance') {
    const distance = toDistance(value, units);
    // Short distances keep a decimal, so a first walk doesn't read "0 km".
    if (distance < 10) return String(whole(Math.round(distance * 1e6) / 1e5) / 10);
    return formatCount(whole(distance));
  }
  if (metric === 'climb') return formatCount(whole(toClimb(value, units)));
  return formatCount(whole(value));
}

function unit(metric: Metric, value: number, units: Units): string {
  switch (metric) {
    case 'distance':
      return distanceUnit(units);
    case 'climb':
      return climbUnit(units);
    case 'hikes':
      return value === 1 ? 'hike' : 'hikes';
    case 'active_weeks':
      return value === 1 ? 'week' : 'weeks';
    case 'cells':
      return value === 1 ? 'new place' : 'new places';
    case 'summits':
      return value === 1 ? 'peak' : 'peaks';
  }
}

/** A track's value in words: "63 km", "5,361 m", "1 hike", "12 weeks", "40 new places", "3 peaks". */
export function formatMetric(
  metric: Metric,
  value: number,
  units: Units,
  round: 'down' | 'up' = 'down',
): string {
  return `${amount(metric, value, units, round)} ${unit(metric, value, units)}`;
}

/**
 * A step's name: the place it is named after, or else its number, in the
 * hiker's units.
 */
export function stepName(
  metric: Metric,
  step: { title: string | null; threshold: number },
  units: Units,
): string {
  return step.title ?? formatMetric(metric, step.threshold, units);
}

// The climb names that don't read as "as high as ...", as in the notifications.
const CLIMB_PHRASES: Record<string, string> = {
  'Apo 5 times': 'Apo 5 times over',
  'Apo 10 times': 'Apo 10 times over',
  'Top of the stratosphere': 'to the top of the stratosphere',
  'Where shooting stars burn': 'to where shooting stars burn',
  'Edge of space': 'to the edge of space',
  'Low orbit': 'to low orbit',
};

// Climb names that are a mountain, so "higher than" makes sense once passed.
const MOUNTAINS = new Set(['Taal', 'Mayon', 'Everest']);

/**
 * The line under a track: what's left to the next stop, or for a climb past a
 * mountain, that you've gone higher than it.
 */
export function trackSentence(
  track: {
    metric: Metric;
    value: number;
    current: { title: string | null; threshold: number } | null;
    next: { title: string | null; threshold: number };
  },
  units: Units,
): string {
  const { metric, value, current, next } = track;
  const left = formatMetric(metric, Math.max(0, next.threshold - value), units, 'up');
  const target = formatMetric(metric, next.threshold, units);
  if (metric === 'distance') {
    return next.title
      ? `${left} until you’ve walked from Manila to ${next.title}`
      : `${left} until you’ve walked ${target}`;
  }
  if (metric === 'climb') {
    if (current?.title && MOUNTAINS.has(current.title)) {
      return `You’ve climbed ${value > current.threshold ? 'higher than' : 'as high as'} ${current.title}`;
    }
    const phrase = next.title ? (CLIMB_PHRASES[next.title] ?? `as high as ${next.title}`) : target;
    return `${left} until you’ve climbed ${phrase}`;
  }
  return `${left} to go`;
}

/** "2 Nov 2026", for when a step was reached. */
export function formatUnlockDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

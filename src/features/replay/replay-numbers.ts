import type { Units } from '@/db/settings';
import {
  climbUnit,
  distanceUnit,
  formatClimb,
  formatClock,
  formatDistance,
  unitNames,
} from '@/features/record/format';

import type { Moment } from './timeline';

export type ReplayNumber = {
  key: 'distance' | 'height' | 'climb';
  value: string;
  /** Under the number: "km", "m high", "m climbed". */
  label: string;
  /** For screen readers: "1.23 kilometers". */
  spoken: string;
};

/** The numbers to show at a moment, in the hiker's units. Unknown ones are left out. */
export function replayNumbers(
  moment: Pick<Moment, 'distanceM' | 'heightM' | 'climbM'>,
  units: Units,
): ReplayNumber[] {
  const names = unitNames(units);
  const numbers: ReplayNumber[] = [];
  if (moment.distanceM !== null) {
    const value = formatDistance(moment.distanceM, units);
    numbers.push({
      key: 'distance',
      value,
      label: distanceUnit(units),
      spoken: `${value} ${names.distance}`,
    });
  }
  if (moment.heightM !== null) {
    const value = formatClimb(moment.heightM, units);
    numbers.push({
      key: 'height',
      value,
      label: `${climbUnit(units)} high`,
      spoken: `${value} ${names.climb} high`,
    });
  }
  if (moment.climbM !== null) {
    const value = formatClimb(moment.climbM, units);
    numbers.push({
      key: 'climb',
      value,
      label: `${climbUnit(units)} climbed`,
      spoken: `${value} ${names.climb} climbed`,
    });
  }
  return numbers;
}

/**
 * The line under the title: who walked it, or the time spent moving so far
 * for your own hike with its times.
 */
export function replaySubtitle(moment: Moment, by: string | null): string | null {
  if (by !== null) return `by ${by}`;
  return moment.movingS === null ? null : `${formatClock(moment.movingS)} moving`;
}

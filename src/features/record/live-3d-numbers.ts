import type { Units } from '@/db/settings';
import { type ReplayNumber, replayNumbers } from '@/features/replay/replay-numbers';
import type { HikeStats } from '@/tracking/hike-stats';

import { climbUnit } from './format';

/**
 * The 3D view's numbers: always how high the hiker is, with a dash while that
 * isn't known, and the distance and climb of a hike in progress (`stats`,
 * null before Start).
 */
export function live3DNumbers(
  heightM: number | null,
  stats: Pick<HikeStats, 'distanceM' | 'elevationGainM'> | null,
  units: Units,
): ReplayNumber[] {
  const numbers = replayNumbers(
    {
      distanceM: stats && stats.distanceM,
      heightM,
      climbM: stats && stats.elevationGainM,
    },
    units,
  );
  if (heightM !== null) return numbers;
  const unknown: ReplayNumber = {
    key: 'height',
    value: '–',
    label: `${climbUnit(units)} high`,
    spoken: 'height not known yet',
  };
  return stats ? [numbers[0], unknown, ...numbers.slice(1)] : [unknown];
}

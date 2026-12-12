import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import type { Units } from '@/db/settings';
import { useUnits } from '@/features/settings/settings-store';
import type { HikeStats } from '@/tracking/hike-stats';
import { fonts } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import {
  climbUnit,
  distanceUnit,
  formatClimb,
  formatDistance,
  formatPace,
  paceUnit,
} from './format';

/** Distance, climb and pace, as the design lists them while recording. */
function recordStats(stats: HikeStats, units: Units) {
  return [
    { key: 'DISTANCE', value: formatDistance(stats.distanceM, units), unit: distanceUnit(units) },
    { key: 'CLIMB', value: formatClimb(stats.elevationGainM, units), unit: climbUnit(units) },
    {
      key: 'PACE',
      value: formatPace(stats.movingTimeS, stats.distanceM, units),
      unit: paceUnit(units),
    },
  ];
}

/** Map view: the three numbers side by side under the clock. */
export function RecordStatsRow({ stats }: { stats: HikeStats }) {
  const units = useUnits();
  return (
    <View style={styles.row}>
      {recordStats(stats, units).map((s) => (
        <View
          key={s.key}
          style={styles.cell}
          accessible
          accessibilityLabel={`${s.key.toLowerCase()}: ${s.value} ${s.unit}`}>
          <Text style={styles.rowValue}>{s.value}</Text>
          <Text variant="label" color="muted2" style={styles.caps}>
            {s.key} · {s.unit}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Stats view: one big number per line, with a rule between them. */
export function RecordStatsList({ stats }: { stats: HikeStats }) {
  const units = useUnits();
  const colors = useColors();
  return (
    <View>
      {recordStats(stats, units).map((s) => (
        <View
          key={s.key}
          style={[styles.line, { borderTopColor: colors.line2 }]}
          accessible
          accessibilityLabel={`${s.key.toLowerCase()}: ${s.value} ${s.unit}`}>
          <Text variant="label" color="muted2" style={styles.caps}>
            {s.key}
          </Text>
          <View style={styles.valueWithUnit}>
            <Text style={styles.bigValue}>{s.value}</Text>
            <Text variant="small" color="muted">
              {s.unit}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  cell: {
    flex: 1,
    gap: 4,
  },
  rowValue: {
    fontFamily: fonts.sans[500],
    fontSize: 22,
    lineHeight: 27,
    fontVariant: ['tabular-nums'],
  },
  caps: {
    fontSize: 11,
    letterSpacing: 0.66,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  valueWithUnit: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  bigValue: {
    fontFamily: fonts.sans[500],
    fontSize: 38,
    lineHeight: 40,
    letterSpacing: -1.1,
    fontVariant: ['tabular-nums'],
  },
});

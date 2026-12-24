import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { fonts } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import type { Journey, Stop } from './journey';

/**
 * A track as a road: the stops by name, a line walked up to where you are,
 * and what's left in words. Opens the track's whole list of stops.
 */
export function JourneyLine({
  name,
  journey,
  onPress,
}: {
  name: string;
  journey: Journey;
  onPress: () => void;
}) {
  const colors = useColors();
  const columns = (content: (stop: Stop, last: boolean) => React.ReactNode, style: object) => (
    <View style={style}>
      {journey.stops.map((stop, i) => {
        // The last stop sits at the end of the line, so its words end there.
        const last = i === journey.stops.length - 1;
        return (
          <View key={stop.step} style={[styles.column, last ? styles.end : styles.middle]}>
            {content(stop, last)}
          </View>
        );
      })}
    </View>
  );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}: ${journey.value}. ${journey.sentence}.`}
      accessibilityHint="Opens every stop"
      style={({ pressed }) => [styles.track, pressed && styles.pressed]}>
      <View style={styles.top}>
        <Text variant="heading" style={styles.name}>
          {name}
        </Text>
        <Text style={[styles.value, { color: colors.text2 }]}>{journey.value}</Text>
      </View>
      {columns(
        (stop, last) => (
          <Text
            style={[
              styles.stopName,
              last && styles.right,
              { color: stop.reached ? colors.text : colors.muted2 },
            ]}>
            {stop.name}
          </Text>
        ),
        styles.names,
      )}
      <View style={styles.road}>
        <View style={[styles.bar, { backgroundColor: colors.line }]} />
        <View
          style={[styles.walked, { width: `${journey.fill * 100}%`, backgroundColor: colors.accent }]}
        />
        <View style={[styles.start, { backgroundColor: colors.accent }]} />
        {journey.stops.map((stop) => (
          <View
            key={stop.step}
            style={[
              styles.dot,
              stop.x >= 1 ? styles.dotEnd : [styles.dotAt, { left: `${stop.x * 100}%` }],
              {
                backgroundColor: stop.reached ? colors.accent : colors.bg,
                borderColor: stop.reached ? colors.accent : colors.line3,
              },
            ]}
          />
        ))}
      </View>
      {columns(
        (stop, last) => (
          <Text style={[styles.amount, last && styles.right, { color: colors.muted3 }]}>
            {stop.amount}
          </Text>
        ),
        styles.amounts,
      )}
      <Text variant="small" color="muted2">
        {journey.sentence}
      </Text>
    </Pressable>
  );
}

const DOT = 15;

const styles = StyleSheet.create({
  track: {
    gap: 6,
  },
  pressed: {
    opacity: 0.7,
  },
  top: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    columnGap: 12,
  },
  name: {
    fontSize: 17,
    lineHeight: 23,
  },
  value: {
    fontFamily: fonts.mono[400],
    fontSize: 13,
    lineHeight: 18,
  },
  names: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  amounts: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  column: {
    flex: 1,
    paddingHorizontal: 2,
  },
  middle: {
    alignItems: 'center',
  },
  end: {
    alignItems: 'flex-end',
    paddingRight: 0,
  },
  right: {
    textAlign: 'right',
  },
  stopName: {
    fontFamily: fonts.sans[500],
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
  amount: {
    fontFamily: fonts.mono[400],
    fontSize: 11,
    lineHeight: 15,
    textAlign: 'center',
  },
  road: {
    height: DOT,
    justifyContent: 'center',
  },
  bar: {
    height: 4,
    borderRadius: 2,
  },
  walked: {
    position: 'absolute',
    left: 0,
    height: 4,
    borderRadius: 2,
  },
  start: {
    position: 'absolute',
    left: 0,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dot: {
    position: 'absolute',
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 2.5,
  },
  dotAt: {
    marginLeft: -DOT / 2,
  },
  dotEnd: {
    right: 0,
  },
});

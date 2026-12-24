import { StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { Text } from '@/components/ui/text';
import { fonts } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { FOOTPRINTS, type LevelView } from './achievements-format';

/**
 * The level: its title big in the sun color, the number beside it, ten
 * footprints for the way through the level, and what's left to the next.
 */
export function LevelBlock({ view }: { view: LevelView }) {
  const colors = useColors();
  return (
    <View
      accessible
      accessibilityLabel={`${view.label} ${view.walked} of ${FOOTPRINTS} footprints walked.`}
      style={styles.block}>
      <View style={styles.top}>
        <Text style={[styles.heading, { color: colors.sun }]}>{view.heading}</Text>
        <Text style={[styles.level, { color: colors.text2 }]}>{view.level}</Text>
      </View>
      <View style={styles.prints} importantForAccessibility="no-hide-descendants">
        <Svg width="100%" height="100%" viewBox="0 0 320 44">
          {Array.from({ length: FOOTPRINTS }, (_, i) => (
            // Left and right foot by turns.
            <G
              key={i}
              transform={`translate(${18 + i * 31.5} ${i % 2 ? 17 : 30}) rotate(${i % 2 ? 90 : 80})`}
              fill={i < view.walked ? colors.accent : colors.line}>
              <Path d="M-4.6 -3 C-6 -11 -3 -15 .6 -15 C4.6 -15 6 -10 4.6 -3 C4 -1 -4 -1 -4.6 -3 Z" />
              <Path d="M-3.8 1.5 H3.9 C4.6 7 2.6 9.4 0 9.4 C-2.8 9.4 -4.6 7 -3.8 1.5 Z" />
            </G>
          ))}
        </Svg>
      </View>
      <Text variant="small" color="muted2">
        {view.toGo}
        {view.nextTitle ? (
          <>
            {', '}
            <Text variant="small">{view.nextTitle}</Text>
          </>
        ) : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: 6,
  },
  top: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    columnGap: 12,
  },
  heading: {
    flexShrink: 1,
    fontFamily: fonts.display[700],
    fontSize: 34,
    lineHeight: 44,
  },
  level: {
    fontFamily: fonts.mono[400],
    fontSize: 13,
    lineHeight: 18,
  },
  prints: {
    width: '100%',
    aspectRatio: 320 / 44,
  },
});

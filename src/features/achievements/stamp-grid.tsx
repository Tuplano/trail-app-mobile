import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { fonts } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { GRID_GAP, type StampGrid as Grid } from './achievements-format';
import { Stamp } from './stamp';
import { stampDate, type StampItem, stampLabel } from './stamp-format';

/**
 * Stamps in a row or a grid, each one a button that opens it. A row of
 * earned ones is `size` wide per stamp.
 */
export function StampRow({
  items,
  size,
  onPress,
  centered = false,
}: {
  items: readonly StampItem[];
  size: number;
  onPress: (item: StampItem) => void;
  /** For one to a row, which would otherwise hug the left edge. */
  centered?: boolean;
}) {
  return (
    <View style={[styles.row, centered && styles.centered]}>
      {items.map((item) => (
        <Pressable
          key={item.key}
          onPress={() => onPress(item)}
          accessibilityRole="button"
          accessibilityLabel={stampLabel(item)}
          style={({ pressed }) => [{ width: size, height: size }, pressed && styles.pressed]}>
          <Stamp
            kind={item.kind}
            code={item.code}
            name={item.name}
            date={item.unlockedAt ? stampDate(item.unlockedAt) : null}
            trail={item.trail}
            earned={item.unlockedAt !== null}
            left={item.left}
            size={size}
          />
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Your stamps: "4 of 26", the earned ones newest first, then the ones not
 * earned yet, smaller, as dashed outlines.
 */
export function StampGrid({
  earned,
  unearned,
  count,
  grid,
  onPress,
}: {
  earned: readonly StampItem[];
  unearned: readonly StampItem[];
  count: string;
  grid: Grid;
  onPress: (item: StampItem) => void;
}) {
  const colors = useColors();
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text variant="heading" accessibilityRole="header">
          Stamps
        </Text>
        <Text style={[styles.count, { color: colors.text2 }]}>{count}</Text>
      </View>
      {earned.length > 0 ? (
        <StampRow
          items={earned}
          size={grid.earned.size}
          onPress={onPress}
          centered={grid.earned.columns === 1}
        />
      ) : (
        <Text variant="small" color="muted2">
          Your first stamp will carry the shape of the trail you walked for it.
        </Text>
      )}
      {unearned.length > 0 ? (
        <StampRow items={unearned} size={grid.unearned.size} onPress={onPress} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 14,
  },
  heading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 12,
  },
  count: {
    fontFamily: fonts.mono[400],
    fontSize: 13,
    lineHeight: 18,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },
  centered: {
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
});

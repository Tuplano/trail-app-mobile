import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { fonts } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

/** Hikes, weeks out, peaks and new places; each opens its track's stops. */
export function NumbersRow({
  numbers,
  onPress,
}: {
  numbers: readonly { code: string; value: string; label: string }[];
  onPress: (code: string) => void;
}) {
  const colors = useColors();
  return (
    <View style={[styles.row, { borderTopColor: colors.line2 }]}>
      {numbers.map((number) => (
        <Pressable
          key={number.code}
          onPress={() => onPress(number.code)}
          accessibilityRole="button"
          accessibilityLabel={`${number.value} ${number.label}`}
          accessibilityHint="Opens every stop"
          style={({ pressed }) => [styles.cell, pressed && styles.pressed]}>
          <Text style={styles.value}>{number.value}</Text>
          <Text variant="label" color="muted2">
            {number.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    // Wraps onto a second line with large fonts.
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  cell: {
    flexGrow: 1,
    flexBasis: 62,
    minHeight: 44,
  },
  pressed: {
    opacity: 0.7,
  },
  value: {
    fontFamily: fonts.display[600],
    fontSize: 22,
    lineHeight: 28,
  },
});

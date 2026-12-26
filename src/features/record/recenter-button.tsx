import { Pressable, StyleSheet } from 'react-native';

import { Text } from '@/components/ui/text';
import { useColors } from '@/theme/use-colors';

import { MAP_TEXT_GROWTH } from './map-chips';

/** Back to the hiker, on both maps. Like "Stats view": solid enough to read over them in either theme. */
export function RecenterButton({ onPress }: { onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={4}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed ? colors.raised : colors.glass, borderColor: colors.line },
      ]}>
      <Text variant="label" color="text" maxFontSizeMultiplier={MAP_TEXT_GROWTH}>
        Recenter
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    // 44 high to the finger with the hitSlop.
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
});

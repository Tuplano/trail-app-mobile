import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { useColors } from '@/theme/use-colors';

/**
 * A setting with two or three choices, as in the design's top card: the
 * name on the left, a small segmented control on the right. `disabled` shows
 * the current choice without letting it change (not built yet).
 */
export function SegmentRow<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  /** `point` is where the option was tapped (window coordinates), for animations. */
  onChange?: (value: T, point: { x: number; y: number }) => void;
  disabled?: boolean;
}) {
  const colors = useColors();

  return (
    <View style={styles.row}>
      {/* Gives way at large text sizes, so the choices stay on screen. */}
      <Text style={styles.label}>{label}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={[
          styles.track,
          // Three choices need more room than two ("System" doesn't fit in 50pt).
          options.length > 2 && styles.trackWide,
          { backgroundColor: colors.bg, opacity: disabled ? 0.6 : 1 },
        ]}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              onPress={(e) =>
                onChange?.(option.value, { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })
              }
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled }}
              // With the track's padding, 44 high to the finger.
              hitSlop={{ top: 3, bottom: 3 }}
              style={[styles.option, selected && { backgroundColor: colors.tint }]}>
              <Text variant="small" color={selected ? 'accentText' : 'muted'}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  label: {
    flexShrink: 1,
  },
  track: {
    width: 150,
    flexDirection: 'row',
    padding: 3,
    borderRadius: 10,
  },
  trackWide: {
    width: 192,
  },
  option: {
    flex: 1,
    minHeight: 38,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

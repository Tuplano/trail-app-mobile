import { Pressable, StyleSheet, View } from 'react-native';

import { Check } from '@/components/ui/icons';
import { Text } from '@/components/ui/text';
import { radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

/**
 * Why you report something: one choice from a short list, with a check mark on
 * the chosen one. Rows like the settings' list, because the reasons are too
 * long for the "Who can see this" control.
 */
export function ReasonPicker<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  disabled: boolean;
}) {
  const colors = useColors();

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Reason"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line2 }]}>
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            style={({ pressed }) => [
              styles.row,
              index < options.length - 1 && {
                borderBottomWidth: 1,
                borderBottomColor: colors.line2,
              },
              selected && { backgroundColor: colors.tint },
              pressed && { backgroundColor: colors.hover },
            ]}>
            <Text color={selected ? 'accentText' : 'text'} style={styles.label}>
              {option.label}
            </Text>
            {selected && <Check size={18} color={colors.accentText} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 16,
  },
  label: {
    flex: 1,
  },
});

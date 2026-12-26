import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { useUnits } from '@/features/settings/settings-store';
import type { FinishedRide, RideChoice } from '@/tracking/recorder-store';
import { radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { rideText } from './ride-text';

/**
 * On the Finish panel: says there's a ride in the hike, and lets the hiker
 * leave it out when that's possible. Neither choice is picked beforehand; the
 * line below them says what Save will do.
 */
export function RideBox({
  ride,
  choice,
  disabled,
  onChoose,
}: {
  ride: FinishedRide;
  choice: RideChoice | null;
  disabled: boolean;
  onChoose: (choice: RideChoice) => void;
}) {
  const colors = useColors();
  const units = useUnits();
  const text = rideText(ride, units);

  if (ride.kind !== 'trim') {
    return (
      <Text variant="small" color="muted">
        {text}
      </Text>
    );
  }
  return (
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.line2 }]}>
      <Text variant="small">{text}</Text>
      <View accessibilityRole="radiogroup" style={styles.choices}>
        <Choice
          label="Leave it out"
          selected={choice === 'leave-out'}
          disabled={disabled}
          onPress={() => onChoose('leave-out')}
        />
        <Choice
          label="Keep it"
          selected={choice === 'keep'}
          disabled={disabled}
          onPress={() => onChoose('keep')}
        />
      </View>
      <Text variant="small" color="muted2">
        {choice === 'leave-out'
          ? "Save deletes that part for good. Until then you can still change this."
          : choice === 'keep'
            ? 'The whole recording will be saved.'
            : "If you don't choose, the whole recording will be saved."}
      </Text>
    </View>
  );
}

function Choice({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      style={({ pressed }) => [
        styles.choice,
        {
          borderColor: selected ? colors.accent : colors.line,
          backgroundColor: selected ? colors.tint : pressed ? colors.hover : 'transparent',
        },
      ]}>
      <Text variant="label" color={selected ? 'accentText' : 'text'} style={styles.choiceText}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 10,
    padding: 14,
    borderRadius: radius.card,
    borderWidth: 1,
  },
  choices: {
    flexDirection: 'row',
    gap: 10,
  },
  // At least a comfortable tap, and taller with large text.
  choice: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  choiceText: {
    textAlign: 'center',
  },
});

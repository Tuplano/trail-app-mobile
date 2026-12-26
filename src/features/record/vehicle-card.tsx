import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

/**
 * Shown while recording when the phone moves like a vehicle. It must make
 * sense both on the way to the trail and on the way home, because the app
 * can't tell which it is. It doesn't suggest Pause: the server would join the
 * two sides of a pause with a straight line and count that as walked.
 */
export function VehicleCard({
  saving,
  onFinish,
  onKeep,
}: {
  saving: boolean;
  onFinish: () => void;
  onKeep: () => void;
}) {
  const colors = useColors();

  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line2 }]}>
      <View style={styles.text}>
        <Text variant="subheading">{"Looks like you're in a vehicle"}</Text>
        <Text variant="small" color="muted">
          On the way to your hike? Keep recording. You can leave this ride out when you finish.
        </Text>
        <Text variant="small" color="muted">
          Already hiked? Finish now, and start a new hike if you walk again after the ride.
        </Text>
      </View>
      <View style={styles.buttons}>
        <Button label="Finish hike" onPress={onFinish} disabled={saving} />
        <Button label="Keep recording" variant="secondary" onPress={onKeep} disabled={saving} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 16,
    padding: 16,
    borderRadius: radius.card,
    borderWidth: 1,
  },
  text: {
    gap: 6,
  },
  buttons: {
    gap: 10,
  },
});

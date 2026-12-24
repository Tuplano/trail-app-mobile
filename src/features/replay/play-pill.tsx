import { StyleSheet, View } from 'react-native';

import { Play } from '@/components/ui/icons';
import { Text } from '@/components/ui/text';
import { fonts, radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

/**
 * "Play hike", on a picture of the route. Only the look: the whole picture is
 * the button, so it is easy to hit.
 */
export function PlayPill({ pressed }: { pressed: boolean }) {
  const colors = useColors();
  return (
    <View style={[styles.pill, { backgroundColor: pressed ? colors.accentPressed : colors.accent }]}>
      <Play size={14} weight="fill" color={colors.onAccent} />
      <Text variant="small" color="onAccent" style={styles.label}>
        Play hike
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingLeft: 11,
    paddingRight: 14,
    borderRadius: radius.pill,
  },
  label: {
    fontFamily: fonts.sans[600],
  },
});

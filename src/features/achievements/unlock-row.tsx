import { Pressable, StyleSheet } from 'react-native';

import { Text } from '@/components/ui/text';
import { useColors } from '@/theme/use-colors';

import { formatUnlockDate } from './progress-format';
import { Stamp } from './stamp';
import type { StampItem } from './stamp-format';

/**
 * Something unlocked, in a list: its small stamp, its name and the day. With
 * `onPress` it is a button.
 */
export function UnlockRow({
  item,
  name,
  paper,
  onPress,
}: {
  item: StampItem;
  /** The server's words for it: "Distance: Sagada", or the badge's name. */
  name: string;
  /** What the row sits on. */
  paper?: string;
  onPress?: () => void;
}) {
  const colors = useColors();
  const date = item.unlockedAt ? formatUnlockDate(item.unlockedAt) : '';
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${name}, ${date}`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.hover }]}>
      <Stamp
        kind={item.kind}
        code={item.code}
        name={item.name}
        trail={item.trail}
        earned
        size={44}
        paper={paper}
      />
      <Text variant="small" numberOfLines={2} style={styles.name}>
        {name}
      </Text>
      <Text variant="label" color="muted2">
        {date}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingVertical: 4,
    paddingHorizontal: 4,
    borderRadius: 10,
  },
  name: {
    flex: 1,
  },
});

import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';

import { GRID_GAP } from './achievements-format';
import type { StampItem } from './stamp-format';
import { StampRow } from './stamp-grid';

/** How many stamps the profile shows. */
export const NEWEST_STAMPS = 3;

/** The profile's few newest stamps, and the way to all of them. */
export function NewestStamps({
  items,
  width,
  onPress,
  onSeeAll,
}: {
  /** Earned ones, newest first. */
  items: readonly StampItem[];
  /** The room across the page. */
  width: number;
  onPress: (item: StampItem) => void;
  onSeeAll: () => void;
}) {
  const size = Math.min(
    130,
    Math.floor((width - GRID_GAP * (NEWEST_STAMPS - 1)) / NEWEST_STAMPS),
  );
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text variant="heading" accessibilityRole="header">
          Stamps
        </Text>
        <Pressable
          onPress={onSeeAll}
          accessibilityRole="button"
          accessibilityLabel="See all stamps"
          style={styles.seeAll}>
          <Text variant="small" color="accentText">
            See all
          </Text>
        </Pressable>
      </View>
      {items.length > 0 ? (
        <StampRow items={items.slice(0, NEWEST_STAMPS)} size={size} onPress={onPress} />
      ) : (
        <Text variant="small" color="muted2">
          No stamps yet. Your first one carries the shape of the trail you walked for it.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 8,
  },
  heading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  seeAll: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
});

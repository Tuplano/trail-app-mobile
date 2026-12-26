import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ChartBar, CloudSlash, Crosshair, type IconProps, Mountains } from '@/components/ui/icons';
import { Text } from '@/components/ui/text';
import { useUnits } from '@/features/settings/settings-store';
import { useColors } from '@/theme/use-colors';

import { formatLength } from './format';

type Icon = React.ComponentType<IconProps>;

/** A small see-through label floating on the map, as in the design. */
function Chip({ icon: Icon, children }: { icon: Icon; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.chip, { backgroundColor: colors.glass, borderColor: colors.line }]}>
      <Icon size={14} color={colors.accentHi} />
      <Text variant="label" color="text2" style={styles.chipText}>
        {children}
      </Text>
    </View>
  );
}

/** A button floating on the map: solid enough to read over it in either theme. */
function MapButton({
  icon: Icon,
  label,
  spoken,
  onPress,
}: {
  icon: Icon;
  label: string;
  /** For screen readers, when the label alone doesn't say enough. */
  spoken?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      hitSlop={4}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: pressed ? colors.raised : colors.glass,
          borderColor: colors.line,
        },
      ]}>
      <Icon size={16} color={colors.accentHi} />
      <Text variant="label" color="text">
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * What floats over the Record map: GPS accuracy (once a fix has arrived),
 * "No signal" while offline, and the buttons that switch to the stats view
 * and open the 3D view (left out without `onShow3D`).
 */
export function MapChips({
  accuracyM,
  offline,
  onShowStats,
  onShow3D,
}: {
  accuracyM: number | null;
  offline: boolean;
  onShowStats: () => void;
  onShow3D?: () => void;
}) {
  const units = useUnits();
  return (
    <View style={styles.row} pointerEvents="box-none">
      <View style={styles.left} pointerEvents="none">
        {accuracyM != null && <Chip icon={Crosshair}>GPS ±{formatLength(accuracyM, units)}</Chip>}
        {offline && <Chip icon={CloudSlash}>No signal · saving to phone</Chip>}
      </View>
      <View style={styles.right} pointerEvents="box-none">
        <MapButton icon={ChartBar} label="Stats view" onPress={onShowStats} />
        {/* Also without signal: the 3D view then says that it needs it. */}
        {onShow3D && (
          <MapButton
            icon={Mountains}
            label="3D"
            spoken="Show the mountains in 3D"
            onPress={onShow3D}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Side by side, so on a small phone or with large text a chip wraps instead
  // of running under the buttons.
  row: {
    position: 'absolute',
    top: 8,
    left: 14,
    right: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
  },
  left: {
    flex: 1,
    paddingTop: 4,
    gap: 6,
    alignItems: 'flex-start',
  },
  // Padded by the buttons' hitSlop, which Android cuts off at the edge.
  right: {
    padding: 4,
    gap: 8,
    alignItems: 'flex-end',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  chipText: {
    flexShrink: 1,
  },
  button: {
    // 44 high to the finger with the hitSlop.
    minHeight: 36,
    minWidth: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
  },
});

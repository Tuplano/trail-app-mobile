import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  ChartBar,
  CloudSlash,
  Crosshair,
  type IconProps,
  Info,
  MagnifyingGlass,
  MapTrifold,
  Mountains,
} from '@/components/ui/icons';
import { Text } from '@/components/ui/text';
import { useUnits } from '@/features/settings/settings-store';
import { useColors } from '@/theme/use-colors';

import { formatLength } from './format';

/** Over the map, large text grows only this much, or the labels would cover it and each other. */
export const MAP_TEXT_GROWTH = 1.4;

type Icon = React.ComponentType<IconProps>;

/** A small see-through label floating on the map, as in the design. */
function Chip({ icon: Icon, children }: { icon: Icon; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.chip, { backgroundColor: colors.glass, borderColor: colors.line }]}>
      <Icon size={14} color={colors.accentHi} />
      <Text variant="label" color="text2" style={styles.chipText} maxFontSizeMultiplier={MAP_TEXT_GROWTH}>
        {children}
      </Text>
    </View>
  );
}

/**
 * A button floating on the map: solid enough to read over it in either theme.
 * Round and without its label when `spoken` is all there is.
 */
function MapButton({
  icon: Icon,
  label,
  spoken,
  onPress,
}: {
  icon: Icon;
  label?: string;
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
        !label && styles.round,
        {
          backgroundColor: pressed ? colors.raised : colors.glass,
          borderColor: colors.line,
        },
      ]}>
      <Icon size={16} color={colors.accentHi} />
      {label && (
        <Text variant="label" color="text" maxFontSizeMultiplier={MAP_TEXT_GROWTH}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/**
 * What floats over the Record map. Left: GPS accuracy (once a fix has
 * arrived), how high the hiker is (in 3D) and "No signal" while offline; a
 * `note` about the 2D/3D switch takes the place of the last two for as long as
 * it shows. Right: the buttons for the stats view, search and 2D/3D.
 *
 * While `searching`, the search box takes the top of the map, so only the
 * note and the 2D/3D button stay, below it.
 */
export function MapChips({
  accuracyM,
  heightM,
  offline,
  note,
  in3D,
  searching,
  bottomInset,
  onShowStats,
  onSearch,
  onSwitch,
}: {
  accuracyM: number | null;
  heightM: number | null;
  offline: boolean;
  note: string | null;
  in3D: boolean;
  searching: boolean;
  /** How much of the map's lower edge is covered. */
  bottomInset: number;
  onShowStats: () => void;
  /** Left out, like `onSwitch`, where there is nothing to search or switch. */
  onSearch?: () => void;
  onSwitch?: () => void;
}) {
  const units = useUnits();
  return (
    <View
      style={[
        styles.row,
        { top: searching ? BELOW_SEARCH : 8, bottom: bottomInset + FOOT_HEIGHT },
      ]}
      pointerEvents="box-none">
      <View style={styles.left} pointerEvents="none">
        {/* Always there, or a screen reader wouldn't say what appears in it. */}
        <View accessibilityLiveRegion="polite" style={!note && styles.noNote}>
          {note && <Chip icon={Info}>{note}</Chip>}
        </View>
        {!searching && accuracyM != null && (
          <Chip icon={Crosshair}>GPS ±{formatLength(accuracyM, units)}</Chip>
        )}
        {!searching && !note && (
          <>
            {heightM != null && (
              <Chip icon={Mountains}>{formatLength(heightM, units)} high</Chip>
            )}
            {offline && <Chip icon={CloudSlash}>No signal · saving to phone</Chip>}
          </>
        )}
      </View>
      <View style={styles.right} pointerEvents="box-none">
        {!searching && <MapButton icon={ChartBar} label="Stats view" onPress={onShowStats} />}
        <View style={styles.pair} pointerEvents="box-none">
          {!searching && onSearch && (
            <MapButton icon={MagnifyingGlass} spoken="Search a place" onPress={onSearch} />
          )}
          {/* Also without signal: a note then says that 3D needs it. */}
          {onSwitch && (
            <MapButton
              icon={in3D ? MapTrifold : Mountains}
              label={in3D ? '2D' : '3D'}
              spoken={in3D ? 'Show the flat map' : 'Show the mountains in 3D'}
              onPress={onSwitch}
            />
          )}
        </View>
      </View>
    </View>
  );
}

/** Where the search box ends, see MapSearch. */
export const BELOW_SEARCH = 60;

/** Kept free for the credits and Recenter. */
const FOOT_HEIGHT = 72;

const styles = StyleSheet.create({
  // Side by side, so on a small phone or with large text a chip wraps instead
  // of running under the buttons.
  row: {
    position: 'absolute',
    left: 14,
    right: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
  },
  // On a very small map the last chip is cut off rather than on top of the credits.
  left: {
    flex: 1,
    maxHeight: '100%',
    overflow: 'hidden',
    paddingTop: 4,
    gap: 6,
    alignItems: 'flex-start',
  },
  // Takes back the gap after it.
  noNote: {
    marginBottom: -6,
  },
  // Padded by the buttons' hitSlop, which Android cuts off at the edge.
  right: {
    padding: 4,
    gap: 8,
    alignItems: 'flex-end',
  },
  pair: {
    flexDirection: 'row',
    gap: 8,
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
  round: {
    width: 36,
    paddingHorizontal: 0,
    justifyContent: 'center',
  },
});

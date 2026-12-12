import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { Stripes } from '@/components/ui/stripes';
import { Text } from '@/components/ui/text';
import type { Hike } from '@/db/hikes';
import type { PathPoint } from '@/db/track-points';
import { formatHikeDuration, hikeTitle } from '@/features/history/hike-summary';
import { climbUnit, distanceUnit, formatClimb, formatDistance } from '@/features/record/format';
import { useUnits } from '@/features/settings/settings-store';
import { fonts, radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { routeOutline } from './route-outline';

const THUMB = 76;

/**
 * The hike being posted, as in the design: a small drawing of the route on
 * stripes, the name, and "12.40 km · 4h 12m · 860 m".
 */
export function HikePostCard({ hike, path }: { hike: Hike; path: readonly PathPoint[] }) {
  const colors = useColors();
  const outline = useMemo(() => routeOutline(path, THUMB, 12), [path]);
  const units = useUnits();
  const summary = [
    `${formatDistance(hike.distanceM, units)} ${distanceUnit(units)}`,
    formatHikeDuration(hike.movingTimeS),
    `${formatClimb(hike.elevationGainM, units)} ${climbUnit(units)}`,
  ].join(' · ');

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line2 }]}>
      {/* A View clips the corners: an Svg's own borderRadius doesn't on Android. */}
      <View
        style={styles.thumb}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {/* The design's diagonal stripes, where a map would be. */}
        <Stripes id="post-thumb-stripes" />
        <Svg width={THUMB} height={THUMB}>
          {outline && (
            <>
              <Path
                d={outline.d}
                stroke={colors.accent}
                strokeOpacity={0.35}
                strokeWidth={6}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Path
                d={outline.d}
                stroke={colors.accentText}
                strokeWidth={2.5}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Circle
                cx={outline.start.x}
                cy={outline.start.y}
                r={4}
                fill={colors.bg}
                stroke={colors.text}
                strokeWidth={2}
              />
              <Circle
                cx={outline.end.x}
                cy={outline.end.y}
                r={3.5}
                fill={colors.accentText}
                stroke={colors.bg}
                strokeWidth={1.5}
              />
            </>
          )}
        </Svg>
      </View>
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={2}>
          {hikeTitle(hike)}
        </Text>
        <Text variant="small" color="muted2">
          {summary}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: radius.card,
    borderWidth: 1,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: 10,
    overflow: 'hidden',
  },
  text: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fonts.sans[500],
  },
});

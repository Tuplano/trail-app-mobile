import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { Stripes } from '@/components/ui/stripes';
import { piecesOutline } from '@/features/posts/route-outline';
import { PlayPill } from '@/features/replay/play-pill';
import { radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

/** The drawing's own box; it is scaled to the card's width. */
const LARGE = { width: 354, height: 156, pad: 20 };
/** Under the large drawing, so its button never covers the route. */
const BUTTON_STRIP = 46;
const COMPACT = { width: 150, height: 84, pad: 12 };

export type RoutePictureProps = {
  postId: string;
  /** The route's parts in walking order. */
  pieces: readonly (readonly { lat: number; lng: number }[])[];
  /** The hike's name, for screen readers. */
  hike: string;
  /** A low strip, for a post whose photos already show the hike. */
  compact: boolean;
  onPlay: () => void;
};

/**
 * A post's route as a drawing on stripes, like the New post card's; tapping
 * it plays the hike. Drawn, not a map: a map in every card would make the
 * feed slow.
 */
export function RoutePicture({ postId, pieces, hike, compact, onPlay }: RoutePictureProps) {
  const colors = useColors();
  const box = compact ? COMPACT : LARGE;
  const outline = useMemo(() => piecesOutline(pieces, box, box.pad), [pieces, box]);
  if (!outline) return null;

  return (
    <Pressable
      onPress={onPlay}
      accessibilityRole="button"
      accessibilityLabel={`Play hike: ${hike}`}
      style={[styles.picture, { height: compact ? box.height : box.height + BUTTON_STRIP, borderColor: colors.line2 }]}>
      {({ pressed }) => (
        <>
          <Stripes id={`route-stripes-${postId}`} />
          <View style={compact ? styles.beside : styles.whole}>
            <Svg
              width={compact ? box.width : '100%'}
              height="100%"
              viewBox={`0 0 ${box.width} ${box.height}`}>
              <Path
                d={outline.d}
                stroke={colors.accent}
                strokeOpacity={0.35}
                strokeWidth={compact ? 6 : 9}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Path
                d={outline.d}
                stroke={colors.accentText}
                strokeWidth={compact ? 2.5 : 3}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Circle
                cx={outline.start.x}
                cy={outline.start.y}
                r={compact ? 4 : 5}
                fill={colors.bg}
                stroke={colors.text}
                strokeWidth={2}
              />
              <Circle
                cx={outline.end.x}
                cy={outline.end.y}
                r={compact ? 3.5 : 4.5}
                fill={colors.accentText}
                stroke={colors.bg}
                strokeWidth={1.5}
              />
            </Svg>
          </View>
          <View style={compact ? styles.pillBeside : styles.pillCorner}>
            <PlayPill pressed={pressed} />
          </View>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picture: {
    marginHorizontal: 18,
    borderRadius: radius.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  whole: {
    ...StyleSheet.absoluteFill,
    bottom: BUTTON_STRIP,
  },
  beside: {
    position: 'absolute',
    left: 4,
    top: 0,
    bottom: 0,
  },
  pillCorner: {
    position: 'absolute',
    right: 10,
    bottom: 10,
  },
  pillBeside: {
    position: 'absolute',
    right: 14,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
});

import type { LngLat } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import type { PathPoint } from '@/db/track-points';
import { replayPalette as colors } from '@/features/replay/replay-colors';
import { mapPageProps } from '@/features/replay/replay-page';

import { live3DColors } from './live-3d-colors';
import { thinLine } from './live-3d-line';
import Live3DPage, { type Live3DPageRef } from './live-3d-page';

/**
 * The app's side of the 3D view: the web view with the page in
 * live-3d-page.tsx, and Recenter over it. Each mount is a new page with its
 * own connection to it, and follows the hiker again.
 */
export function Live3DMap({
  path,
  spot,
  ready,
  still,
  covered,
  onReady,
  onGround,
  onFail,
}: {
  path: readonly PathPoint[];
  spot: LngLat;
  ready: boolean;
  still: boolean;
  /** Parts covered by the screen's own buttons and numbers, in points. */
  covered: { top: number; bottom: number };
  onReady: () => Promise<void>;
  onGround: (heightM: number | null, mountains: boolean) => Promise<void>;
  onFail: (why: string) => Promise<void>;
}) {
  const page = useRef<Live3DPageRef>(null);
  // Every render sends the props to the page again, so they stay small: only
  // where to open. The line goes when it changes.
  const [openedAt] = useState(spot);
  const [following, setFollowing] = useState(true);
  const line = useMemo(() => thinLine(path), [path]);

  useEffect(() => {
    if (ready) page.current?.sync(line, spot);
  }, [ready, line, spot]);

  return (
    <View style={styles.fill}>
      {/* A picture to screen readers; what it says in numbers is read below it. */}
      <View
        style={styles.fill}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <Live3DPage
          ref={page}
          dom={mapPageProps((why) => void onFail(why))}
          spot={openedAt}
          colors={live3DColors}
          covered={covered}
          still={still}
          onReady={onReady}
          onGround={onGround}
          onFollowing={async (next) => setFollowing(next)}
          onFail={onFail}
        />
      </View>
      {/* Like the one on Record's map. */}
      {ready && !following && (
        <Pressable
          onPress={() => page.current?.recenter()}
          accessibilityRole="button"
          hitSlop={4}
          style={({ pressed }) => [
            styles.recenter,
            {
              bottom: covered.bottom,
              backgroundColor: pressed ? colors.raised : colors.glass,
              borderColor: colors.line,
            },
          ]}>
          <Text variant="label" style={{ color: colors.text }}>
            Recenter
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFill,
  },
  recenter: {
    position: 'absolute',
    right: 12,
    // 44 high to the finger with the hitSlop; grows with large text.
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
});

import type { LngLat } from '@maplibre/maplibre-react-native';
import { type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { MAP_CREDITS, TERRAIN_CREDIT } from '@/config/replay-map';
import type { PathPoint } from '@/db/track-points';
import type { Place } from '@/features/map-search/place-search';
import { Credits } from '@/features/replay/replay-controls';
import { mapPageProps } from '@/features/replay/replay-page';

import { live3DColors } from './live-3d-colors';
import { thinLine } from './live-3d-line';
import Live3DPage, { type Live3DPageRef } from './live-3d-page';
import { type MapHandle, type MapLook, sameLook } from './map-look';
import type { Ground } from './map-switch';
import { RecenterButton } from './recenter-button';

const CREDITS = [...MAP_CREDITS, TERRAIN_CREDIT];

/**
 * The app's side of the 3D map: the web view with the page in
 * live-3d-page.tsx, and the credits and Recenter over it. Each mount is a new
 * page with its own connection to it.
 */
export function Live3DMap({
  ref,
  path,
  spot,
  place,
  look,
  showing,
  bottomInset,
  onDrawn,
  onLook,
  onRecenter,
  onGround,
  onFail,
}: {
  ref: Ref<MapHandle>;
  path: readonly PathPoint[];
  spot: LngLat | null;
  place: Place | null;
  /** Where the maps look. This one opens there, and once drawn catches up with it. */
  look: MapLook;
  /** It is drawn and in front. Until then it loads behind the flat map. */
  showing: boolean;
  bottomInset: number;
  onDrawn: () => void;
  onLook: (look: MapLook) => void;
  onRecenter: () => void;
  onGround: (ground: Ground) => void;
  onFail: (why: string) => void;
}) {
  const page = useRef<Live3DPageRef>(null);
  const still = useReducedMotion();
  // Every render sends the props to the page again, so they stay small: only
  // how to open. The line goes when it changes.
  const [opened] = useState({ look, spot, bottomInset });
  const line = useMemo(() => thinLine(path), [path]);
  const pin = useMemo(
    () => place && { spot: [place.lng, place.lat] as LngLat, name: place.name },
    [place],
  );

  // A page still loading can't be asked anything; it catches up below.
  useImperativeHandle(
    ref,
    () => ({ goTo: (target) => (showing ? page.current?.goTo(target) : undefined) }),
    [showing],
  );

  useEffect(() => {
    if (showing) page.current?.sync(line, spot, pin);
  }, [showing, line, spot, pin]);

  useEffect(() => {
    if (showing && !sameLook(look, opened.look)) page.current?.lookAt(look);
    // Only when it takes over: from then on it's this map that moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing]);

  return (
    <View style={styles.fill}>
      {/* A picture to screen readers; the numbers are read below it. */}
      <View
        style={styles.fill}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <Live3DPage
          ref={page}
          dom={mapPageProps(onFail)}
          look={opened.look}
          spot={opened.spot}
          colors={live3DColors}
          bottomInset={opened.bottomInset}
          still={still}
          onReady={async () => onDrawn()}
          onGround={async (ground) => onGround(ground)}
          onLook={async (next) => onLook(next)}
          onFail={async (why) => onFail(why)}
        />
      </View>
      {/* Side by side, so neither covers the other. */}
      {showing && (
        <View pointerEvents="box-none" style={[styles.foot, { bottom: 8 + bottomInset }]}>
          <View style={styles.credits} pointerEvents="box-none">
            <Credits credits={CREDITS} />
          </View>
          {!look.following && spot && (
            <RecenterButton
              onPress={() => {
                page.current?.recenter();
                onRecenter();
              }}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFill,
  },
  // Padded by Recenter's hitSlop, which Android cuts off at the edge.
  foot: {
    position: 'absolute',
    left: 12,
    right: 8,
    padding: 4,
    paddingLeft: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  credits: {
    flex: 1,
  },
});

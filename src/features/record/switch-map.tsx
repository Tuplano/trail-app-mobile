import type { LngLat } from '@maplibre/maplibre-react-native';
import { type Ref, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FALLBACK_CENTER, FOLLOW_ZOOM, UNKNOWN_ZOOM } from '@/config/map';
import type { PathPoint } from '@/db/track-points';
import type { Place } from '@/features/map-search/place-search';
import { palettes } from '@/theme/tokens';

import { dotTarget } from './glide';
import type { Here } from './gps-fix';
import { Live3DMap } from './live-3d-map';
import { LiveTrackMap } from './live-track-map';
import { handOver, latestLook, type MapHandle, type MapLook, placeTarget } from './map-look';
import type { MapSwitchControls } from './use-map-switch';

export type SwitchMapRef = {
  /** Goes to a searched place, and stops following the hiker. */
  goToPlace: (place: Place) => void;
  /** Where it looks, or null while unknown. */
  center: () => LngLat | null;
};

/**
 * One map that switches between 2D and 3D in place: it keeps where you look,
 * whether it follows you, and the searched place. Underneath they are two:
 * LiveTrackMap (native, light, the default) and Live3DMap (a web page). `maps`
 * from useMapSwitch says which are there; the rest is as for LiveTrackMap.
 */
export function SwitchMap({
  ref,
  maps,
  path,
  live,
  recording = false,
  here = null,
  place = null,
  onRecenter,
  bottomInset = 0,
}: {
  ref?: Ref<SwitchMapRef>;
  maps: MapSwitchControls;
  path: readonly PathPoint[];
  live: boolean;
  recording?: boolean;
  here?: Here | null;
  /** A searched place, marked with its name. */
  place?: Place | null;
  onRecenter?: () => void;
  bottomInset?: number;
}) {
  const flat = useRef<MapHandle>(null);
  const page = useRef<MapHandle>(null);
  const [look, setLook] = useState<MapLook | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  const [lng, lat] = (live && dotTarget({ recording, path, here })?.spot) || [null, null];
  // The same object while the place is the same, or each GPS fix would be
  // sent to the 3D page, also when only its accuracy changed.
  const spot = useMemo<LngLat | null>(
    () => (lng === null || lat === null ? null : [lng, lat]),
    [lng, lat],
  );
  // Nothing heard from the flat map yet: it is where it opened.
  const known = handOver(look, spot);
  const now: MapLook = known ?? {
    center: spot ?? FALLBACK_CENTER,
    zoom: spot ? FOLLOW_ZOOM : UNKNOWN_ZOOM,
    following: true,
  };

  useImperativeHandle(ref, () => ({
    goToPlace: (to) => {
      const target = placeTarget(to, size);
      setLook({ ...target, following: false });
      // Also the one still loading behind, so it doesn't show up elsewhere.
      flat.current?.goTo(target);
      page.current?.goTo(target);
    },
    center: () => known?.center ?? spot,
  }));

  const front = maps.layers.at(-1)?.id;
  return (
    <View
      style={[styles.fill, { backgroundColor: palettes.dark.bg }]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize({ width, height });
      }}>
      {maps.layers.map(({ id, kind }) => {
        const showing = id === front;
        // A map loading behind also says where it looks; that's no news.
        const onLook = (next: MapLook) => {
          if (showing) setLook((last) => latestLook(last, next));
        };
        return (
          <View
            key={id}
            style={StyleSheet.absoluteFill}
            accessibilityElementsHidden={!showing}
            importantForAccessibility={showing ? 'auto' : 'no-hide-descendants'}>
            {kind === '2d' ? (
              <LiveTrackMap
                ref={flat}
                path={path}
                live={live}
                recording={recording}
                here={here}
                place={place}
                look={known}
                style={styles.flat}
                bottomInset={bottomInset}
                onDrawn={() => maps.drawn(id)}
                onLook={onLook}
                onRecenter={onRecenter}
              />
            ) : (
              <Live3DMap
                ref={page}
                path={path}
                spot={spot}
                place={place}
                look={now}
                showing={showing}
                bottomInset={bottomInset}
                onDrawn={() => maps.drawn(id)}
                onLook={onLook}
                onRecenter={() => onRecenter?.()}
                onGround={(ground) => maps.saidGround(id, ground)}
                onFail={(why) => maps.failed(id, why)}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  flat: {
    minHeight: 0,
    borderRadius: 0,
    borderWidth: 0,
  },
});

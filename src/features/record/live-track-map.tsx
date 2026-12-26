import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map as MapView,
} from '@maplibre/maplibre-react-native';
import { type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { FALLBACK_CENTER, FOLLOW_ZOOM, MAP_STYLES, UNKNOWN_ZOOM } from '@/config/map';
import type { PathPoint } from '@/db/track-points';
import type { Place } from '@/features/map-search/place-search';
import { palettes, radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { type CameraMove, cameraMove } from './follow-camera';
import { GlidingDot, GlidingTip } from './gliding-dot';
import { dotTarget, type Glide, nextGlide, settledCount } from './glide';
import type { Here } from './gps-fix';
import type { MapHandle, MapLook, MapTarget } from './map-look';
import { PlacePin } from './place-pin';
import { RecenterButton } from './recenter-button';
import { atLeastSpan, boundsOf, lineOrNothing, NOTHING, toLngLat, toPointFeature } from './track-shape';
import { useInView } from './use-in-view';

/** Space around the track when the whole hike is shown. */
const FIT_PADDING = { top: 40, right: 40, bottom: 40, left: 40 };

/**
 * For everything drawn on the map. The map is dark in both themes, and the
 * light theme's darker moss would hardly show on it.
 */
const mapColors = palettes.dark;

/**
 * The hike's track drawn on a map.
 *
 * - `live` (before Start and while recording): a "you are here" dot that
 *   glides from place to place, and the map follows it. Dragging the map
 *   stops following; a Recenter button brings it back, at the following zoom.
 *   While `recording` the dot sits on the end of the line (see dotTarget).
 * - not live (finished): the map frames the whole track.
 *
 * `here` is where the phone is now (see useHere), or null while unknown.
 * `style` overrides the frame's size (it fills the free space by default).
 * `gestures={false}` makes it a still picture, e.g. inside a scrolling page,
 * where dragging should scroll the page rather than move the map.
 * `bottomInset` lifts the logo, attribution and Recenter button, e.g. above
 * a panel that overlaps the map's lower edge.
 *
 * The rest is for a map that takes turns with a 3D one, see SwitchMap.
 */
export function LiveTrackMap({
  ref,
  path,
  live,
  recording = false,
  here = null,
  style,
  gestures = true,
  bottomInset = 0,
  place = null,
  look = null,
  onDrawn,
  onLook,
  onRecenter,
}: {
  ref?: Ref<MapHandle>;
  path: readonly PathPoint[];
  live: boolean;
  recording?: boolean;
  here?: Here | null;
  style?: ViewStyle;
  gestures?: boolean;
  bottomInset?: number;
  /** A searched place, marked with its name. */
  place?: Place | null;
  /** Where the other map was looking; this one opens there. Only the first value counts. */
  look?: MapLook | null;
  /** The first view is on screen. */
  onDrawn?: () => void;
  /** Where the map looks, each time it has moved. */
  onLook?: (look: MapLook) => void;
  onRecenter?: () => void;
}) {
  const colors = useColors();
  // Always the dark style, even in the light theme: offline regions are
  // downloaded for it (see offline-areas-store), so it's the one that still
  // draws on a trail with no signal.
  const mapStyle = MAP_STYLES.dark;
  const cameraRef = useRef<CameraRef>(null);
  const [opened] = useState(look);
  const [following, setFollowing] = useState(opened?.following ?? true);
  // Camera moves made before the map has loaded are lost: it applies its
  // starting view once loaded, over them. So moves wait for this.
  const [mapLoaded, setMapLoaded] = useState(false);
  const goOnceLoaded = useRef<MapTarget | null>(null);

  // The library's own ways to animate don't fit: its location dot can't sit on
  // the smoothed line, and its Animated values redraw at every frame from JS.
  const [glide, setGlide] = useState<Glide | null>(null);
  const inView = useInView();
  const still = useReducedMotion() || !inView;
  const target = useMemo(
    () => (live ? dotTarget({ recording, path, here }) : null),
    [live, recording, path, here],
  );
  useEffect(() => {
    // With the next frame, together with the first step of the glide.
    const frame = requestAnimationFrame(() => {
      const now = performance.now();
      setGlide((current) => target && nextGlide(current, target, path, { now, still }));
    });
    return () => cancelAnimationFrame(frame);
  }, [target, path, still]);

  // The line up to where the dot set off; GlidingTip draws the rest. So it
  // never runs ahead of the dot. Not live, it's simply the whole line.
  const settled = live && glide ? settledCount(path, glide.lineFrom) : path.length;
  const line = useMemo(() => lineOrNothing(path.slice(0, settled)), [path, settled]);
  const tipFrom = useMemo(
    () => (settled > 0 && settled < path.length ? toLngLat(path[settled - 1]) : null),
    [path, settled],
  );
  const start = useMemo(() => (path.length > 0 ? toPointFeature(path[0]) : null), [path]);
  const end = useMemo(() => (path.length > 1 ? toPointFeature(path[path.length - 1]) : null), [path]);
  const bounds = useMemo(() => {
    const box = live ? null : boundsOf(path);
    return box ? atLeastSpan(box) : null;
  }, [live, path]);
  const position = target?.spot ?? null;
  // Whether the camera is already on the hiker: true from the start when the
  // map opens with their position known (see initialViewState below).
  const placed = useRef(position !== null);

  const move = (next: CameraMove, glideMs = 0) => {
    const camera = cameraRef.current;
    if (!camera || !mapLoaded || next.type === 'none') return;
    placed.current = true;
    if (next.type === 'jump') camera.jumpTo({ center: next.center, zoom: next.zoom });
    else if (next.type === 'fly') {
      camera.flyTo({ center: next.center, zoom: next.zoom, duration: 800 });
    } else if (glideMs === 0) camera.jumpTo({ center: next.center });
    // As long and as steady as the dot's glide, so it stays in the middle.
    else camera.easeTo({ center: next.center, duration: glideMs, easing: 'linear' });
  };

  // Follow the hiker as the dot sets off for a new place.
  useEffect(() => {
    if (!live || !glide) return;
    const spot = glide.to[glide.to.length - 1].spot;
    move(cameraMove({ here: spot, following, placed: placed.current }), glide.durationMs);
    // Only a new position should move the camera; `following` turning back
    // on is handled by Recenter itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, mapLoaded, glide]);

  useImperativeHandle(ref, () => ({
    goTo: (target) => {
      setFollowing(false);
      if (mapLoaded) cameraRef.current?.flyTo({ ...target, duration: 800 });
      else goOnceLoaded.current = target;
    },
  }));

  const recenter = () => {
    setFollowing(true);
    goOnceLoaded.current = null;
    if (position) onLook?.({ center: position, zoom: FOLLOW_ZOOM, following: true });
    onRecenter?.();
    move(cameraMove({ here: position, following: true, placed: placed.current, recenter: true }));
  };

  // Opens where the other map was, or on the hiker when already known, else
  // zoomed out over a default area until the first position arrives (then it
  // jumps in).
  const initialViewState = opened
    ? { center: opened.center, zoom: opened.zoom }
    : position
      ? { center: position, zoom: FOLLOW_ZOOM }
      : { center: FALLBACK_CENTER, zoom: UNKNOWN_ZOOM };

  return (
    <View style={[styles.frame, { borderColor: colors.line2 }, style]}>
      <MapView
        style={styles.map}
        mapStyle={mapStyle}
        compass={false}
        logoPosition={{ bottom: 8 + bottomInset, left: 8 }}
        attributionPosition={{ bottom: 8 + bottomInset, right: 8 }}
        dragPan={gestures}
        touchZoom={gestures}
        doubleTapZoom={gestures}
        doubleTapHoldZoom={gestures}
        touchRotate={gestures}
        touchPitch={gestures}
        onDidFinishLoadingMap={() => {
          setMapLoaded(true);
          if (goOnceLoaded.current) cameraRef.current?.jumpTo(goOnceLoaded.current);
          goOnceLoaded.current = null;
          onDrawn?.();
        }}
        // Dragging or zooming the map stops following, until Recenter.
        onRegionWillChange={(e) => {
          if (live && e.nativeEvent.userInteraction) setFollowing(false);
        }}
        onRegionDidChange={(e) => {
          const { center, zoom, userInteraction } = e.nativeEvent;
          onLook?.({ center, zoom, following: following && !(live && userInteraction) });
        }}>
        <Camera
          ref={cameraRef}
          initialViewState={initialViewState}
          {...(bounds ? { bounds, padding: FIT_PADDING, duration: 0 } : {})}
        />
        {/*
          Drawn as in the design: a soft wide band under a thin bright line.
          While live every source is there from the start, empty if need be:
          the map draws them in the order they were added, and the dot must
          stay on top.
        */}
        {(live || path.length >= 2) && (
          <GeoJSONSource id="hike-track" data={line}>
            <Layer
              id="hike-track-casing"
              type="line"
              style={{
                lineColor: mapColors.accent,
                lineOpacity: 0.28,
                lineWidth: 10,
                // Cut straight where the tip carries on, see GlidingTip.
                lineCap: tipFrom ? 'butt' : 'round',
                lineJoin: 'round',
              }}
            />
            <Layer
              id="hike-track-line"
              type="line"
              style={{
                lineColor: mapColors.accentHi,
                lineWidth: 3.5,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
          </GeoJSONSource>
        )}
        {live && <GlidingTip glide={glide} from={tipFrom} inView={inView} />}
        {/* Where the hike started: a hollow dot. */}
        {(live || start) && (
          <GeoJSONSource id="hike-start" data={start ?? NOTHING}>
            <Layer
              id="hike-start-dot"
              type="circle"
              style={{
                circleRadius: 5,
                circleColor: mapColors.bg,
                circleStrokeColor: mapColors.text,
                circleStrokeWidth: 2,
              }}
            />
          </GeoJSONSource>
        )}
        {/* Where it ended: a filled dot. While live, the "you are here" dot shows the end instead. */}
        {!live && end && (
          <GeoJSONSource id="hike-end" data={end}>
            <Layer
              id="hike-end-dot"
              type="circle"
              style={{
                circleRadius: 5,
                circleColor: mapColors.accentText,
                circleStrokeColor: mapColors.bg,
                circleStrokeWidth: 2,
              }}
            />
          </GeoJSONSource>
        )}
        {live && <PlacePin place={place} />}
        {live && <GlidingDot glide={glide} inView={inView} />}
      </MapView>
      {live && !following && position && (
        <View style={[styles.recenter, { bottom: 8 + bottomInset }]}>
          <RecenterButton onPress={recenter} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    flex: 1,
    minHeight: 180,
    borderRadius: radius.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  map: {
    flex: 1,
  },
  // Padded by the button's hitSlop, which Android cuts off at the edge.
  recenter: {
    position: 'absolute',
    right: 8,
    padding: 4,
  },
});

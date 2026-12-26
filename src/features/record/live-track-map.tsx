import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map as MapView,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { Text } from '@/components/ui/text';
import { FALLBACK_CENTER, FOLLOW_ZOOM, MAP_STYLES } from '@/config/map';
import type { PathPoint } from '@/db/track-points';
import { palettes, radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

import { type CameraMove, cameraMove } from './follow-camera';
import { GlidingDot, GlidingTip } from './gliding-dot';
import { dotTarget, type Glide, nextGlide, settledCount } from './glide';
import type { Here } from './gps-fix';
import { atLeastSpan, boundsOf, lineOrNothing, NOTHING, toLngLat, toPointFeature } from './track-shape';
import { useInView } from './use-in-view';

/** Space around the track when the whole hike is shown. */
const FIT_PADDING = { top: 40, right: 40, bottom: 40, left: 40 };

/** How zoomed out the map opens before it knows where the hiker is. */
const UNKNOWN_ZOOM = 10;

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
 */
export function LiveTrackMap({
  path,
  live,
  recording = false,
  here = null,
  style,
  gestures = true,
  bottomInset = 0,
}: {
  path: readonly PathPoint[];
  live: boolean;
  recording?: boolean;
  here?: Here | null;
  style?: ViewStyle;
  gestures?: boolean;
  bottomInset?: number;
}) {
  const colors = useColors();
  // Always the dark style, even in the light theme: offline regions are
  // downloaded for it (see offline-areas-store), so it's the one that still
  // draws on a trail with no signal.
  const mapStyle = MAP_STYLES.dark;
  const cameraRef = useRef<CameraRef>(null);
  const [following, setFollowing] = useState(true);
  // Camera moves made before the map has loaded are lost: it applies its
  // starting view once loaded, over them. So moves wait for this.
  const [mapLoaded, setMapLoaded] = useState(false);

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

  const recenter = () => {
    setFollowing(true);
    move(cameraMove({ here: position, following: true, placed: placed.current, recenter: true }));
  };

  // Opens on the hiker when already known, else zoomed out over a default
  // area until the first position arrives (then it jumps in).
  const initialViewState = position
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
        onDidFinishLoadingMap={() => setMapLoaded(true)}
        // Dragging or zooming the map stops following, until Recenter.
        onRegionWillChange={(e) => {
          if (live && e.nativeEvent.userInteraction) setFollowing(false);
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
        {live && <GlidingDot glide={glide} inView={inView} />}
      </MapView>
      {/* Like "Stats view": solid enough to read over the map in either theme. */}
      {live && !following && position && (
        <Pressable
          onPress={recenter}
          accessibilityRole="button"
          hitSlop={4}
          style={({ pressed }) => [
            styles.recenter,
            {
              bottom: 12 + bottomInset,
              backgroundColor: pressed ? colors.raised : colors.glass,
              borderColor: colors.line,
            },
          ]}>
          <Text variant="label" color="text">
            Recenter
          </Text>
        </Pressable>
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

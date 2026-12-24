import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map as MapView,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { MAP_STYLE_URLS } from '@/config/map';

import type { PlayClock } from './play-clock';
import { cameraAt, overviewOf, type View } from './replay-camera';
import { replayColors as colors } from './replay-colors';
import { momentAt, type Replay, routeLines, walkedLines } from './timeline';
import { useProgress } from './use-play-clock';

/** How often the map moves. The camera glides in between. */
const STEP_MS = 100;

/** The simple map starts even if it can't load: the route itself needs no signal. */
const START_ANYWAY_MS = 5000;

const asLines = (lines: [number, number][][]): GeoJSON.Feature<GeoJSON.MultiLineString> => ({
  type: 'Feature',
  properties: {},
  geometry: { type: 'MultiLineString', coordinates: lines },
});

/**
 * The same replay on the app's own flat map, seen from straight above: for
 * phones where the 3D one is slow or can't be shown. It can use downloaded
 * regions, so it also works without signal.
 */
export function ReplayMapFlat({
  replay,
  clock,
  view,
  onReady,
}: {
  replay: Replay;
  clock: PlayClock;
  view: View;
  onReady: () => void;
}) {
  const camera = useRef<CameraRef>(null);
  const [loaded, setLoaded] = useState(false);
  const progress = useProgress(clock, STEP_MS);
  const overview = useMemo(() => overviewOf(replay, view), [replay, view]);
  const route = useMemo(() => asLines(routeLines(replay)), [replay]);

  useEffect(() => {
    const timer = setTimeout(() => setLoaded(true), START_ANYWAY_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (loaded) onReady();
  }, [loaded, onReady]);

  const spot = cameraAt(replay, overview, progress, { turning: false, tilted: false });
  const [lng, lat] = spot.center;
  const { zoom } = spot;
  const padding = useMemo(
    () => ({ top: view.top, bottom: view.bottom, left: 0, right: 0 }),
    [view.top, view.bottom],
  );
  useEffect(() => {
    if (!loaded) return;
    const stop = { center: [lng, lat] as [number, number], zoom, padding };
    if (clock.playing) camera.current?.easeTo({ ...stop, duration: STEP_MS, easing: 'linear' });
    else camera.current?.jumpTo(stop);
  }, [loaded, clock.playing, lng, lat, zoom, padding]);

  const moment = momentAt(replay, progress);
  const walked = asLines(walkedLines(replay, moment));
  const dot: GeoJSON.Feature<GeoJSON.Point> = {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Point', coordinates: [moment.dot.lng, moment.dot.lat] },
  };

  return (
    <MapView
      style={styles.map}
      mapStyle={MAP_STYLE_URLS.dark}
      compass={false}
      logo={false}
      // The replay shows the credits itself, with links.
      attribution={false}
      dragPan={false}
      touchZoom={false}
      doubleTapZoom={false}
      doubleTapHoldZoom={false}
      touchRotate={false}
      touchPitch={false}
      onDidFinishLoadingMap={() => setLoaded(true)}>
      <Camera
        ref={camera}
        initialViewState={{ center: overview.center, zoom: overview.zoom, padding }}
      />
      <GeoJSONSource id="replay-route" data={route}>
        <Layer
          id="replay-route-line"
          type="line"
          style={{
            lineColor: colors.ahead,
            lineOpacity: 0.6,
            lineWidth: 3,
            lineCap: 'round',
            lineJoin: 'round',
          }}
        />
      </GeoJSONSource>
      <GeoJSONSource id="replay-walked" data={walked}>
        <Layer
          id="replay-walked-line"
          type="line"
          style={{ lineColor: colors.walked, lineWidth: 6, lineCap: 'round', lineJoin: 'round' }}
        />
      </GeoJSONSource>
      <GeoJSONSource id="replay-dot" data={dot}>
        <Layer
          id="replay-dot-circle"
          type="circle"
          style={{
            circleRadius: 8,
            circleColor: colors.dot,
            circleOpacity: moment.dot.opacity,
            circleStrokeColor: colors.walked,
            circleStrokeWidth: 4,
            circleStrokeOpacity: moment.dot.opacity,
          }}
        />
      </GeoJSONSource>
    </MapView>
  );
}

const styles = StyleSheet.create({
  map: {
    flex: 1,
  },
});

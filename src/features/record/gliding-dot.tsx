import { GeoJSONSource, Layer, type LngLat } from '@maplibre/maplibre-react-native';
import { useEffect, useState } from 'react';

import { palettes } from '@/theme/tokens';

import { type Glide, glideAt } from './glide';
import { lineOrNothing, NOTHING, toPointFeature } from './track-shape';

/** At most 25 steps a second: smooth for a dot at walking pace, and light on the phone. */
const STEP_MS = 40;

const mapColors = palettes.dark; // like the rest of the map, see live-track-map.tsx

/**
 * The dot's place, read again while it moves. Used only by the small
 * components below, so that a step draws just them again, and not the map or
 * the Record screen. Nothing runs once it has arrived or while out of view.
 */
function useGlideAt(glide: Glide, inView: boolean) {
  const [now, setNow] = useState(glide.startedAt);

  useEffect(() => {
    if (!inView || glide.durationMs === 0) return;
    const end = glide.startedAt + glide.durationMs;
    let drawnAt = -Infinity;
    const step = () => {
      const time = performance.now();
      if (time >= end || time - drawnAt >= STEP_MS) {
        drawnAt = time;
        setNow(time);
      }
      if (time < end) frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [glide, inView]);

  return glideAt(glide, now);
}

/**
 * The newest piece of the line, from the settled line's end (`from`) to the
 * dot. Apart from the rest, so the whole line isn't sent to the map again
 * with every step.
 */
export function GlidingTip({
  glide,
  from,
  inView,
}: {
  glide: Glide | null;
  from: LngLat | null;
  inView: boolean;
}) {
  return glide && from ? <MovingTip glide={glide} from={from} inView={inView} /> : <Tip />;
}

function MovingTip({ glide, from, inView }: { glide: Glide; from: LngLat; inView: boolean }) {
  const { spot, passed } = useGlideAt(glide, inView);
  return <Tip spots={[from, ...passed, spot]} />;
}

function Tip({ spots = [] }: { spots?: LngLat[] }) {
  return (
    <GeoJSONSource id="hike-tip" data={lineOrNothing(spots.map(([lng, lat]) => ({ lng, lat })))}>
      <Layer
        id="hike-tip-casing"
        type="line"
        style={{
          lineColor: mapColors.accent,
          lineOpacity: 0.28,
          lineWidth: 10,
          // Cut straight, like the settled line's end: two see-through round
          // ends over each other would show as a darker spot.
          lineCap: 'butt',
          lineJoin: 'round',
        }}
      />
      <Layer
        id="hike-tip-line"
        type="line"
        style={{
          lineColor: mapColors.accentHi,
          lineWidth: 3.5,
          lineCap: 'round',
          lineJoin: 'round',
        }}
      />
    </GeoJSONSource>
  );
}

/** Where the hiker is now: a soft halo under a bright dot. */
export function GlidingDot({ glide, inView }: { glide: Glide | null; inView: boolean }) {
  return glide ? <MovingDot glide={glide} inView={inView} /> : <Dot />;
}

function MovingDot({ glide, inView }: { glide: Glide; inView: boolean }) {
  const { spot } = useGlideAt(glide, inView);
  return <Dot spot={spot} />;
}

function Dot({ spot }: { spot?: LngLat }) {
  return (
    <GeoJSONSource
      id="you-are-here"
      data={spot ? toPointFeature({ lng: spot[0], lat: spot[1] }) : NOTHING}>
      <Layer
        id="you-are-here-halo"
        type="circle"
        style={{ circleRadius: 14, circleColor: mapColors.accent, circleOpacity: 0.28 }}
      />
      <Layer
        id="you-are-here-dot"
        type="circle"
        style={{
          circleRadius: 6,
          circleColor: mapColors.accentHi,
          circleStrokeColor: mapColors.text,
          circleStrokeWidth: 2,
        }}
      />
    </GeoJSONSource>
  );
}

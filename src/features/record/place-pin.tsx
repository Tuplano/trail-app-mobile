import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';

import type { Place } from '@/features/map-search/place-search';
import { palettes } from '@/theme/tokens';

import { NOTHING, toPointFeature } from './track-shape';

const mapColors = palettes.dark; // like the rest of the map, see live-track-map.tsx

/**
 * A searched place on the flat map: a dot with its name above it. The 3D map
 * draws the same one, see live-3d-page.tsx. Always there, empty without a
 * place, so it stays under the hiker's dot.
 */
export function PlacePin({ place }: { place: Place | null }) {
  const data = place ? { ...toPointFeature(place), properties: { name: place.name } } : NOTHING;
  return (
    <GeoJSONSource id="searched-place" data={data}>
      <Layer
        id="searched-place-dot"
        type="circle"
        style={{
          circleRadius: 6,
          circleColor: mapColors.sun,
          circleStrokeColor: mapColors.bg,
          circleStrokeWidth: 3,
        }}
      />
      <Layer
        id="searched-place-name"
        type="symbol"
        style={{
          textField: ['get', 'name'],
          // The one font the map's style has.
          textFont: ['Noto Sans Regular'],
          textSize: 14,
          textAnchor: 'bottom',
          textOffset: [0, -0.8],
          textColor: mapColors.text,
          textHaloColor: mapColors.bg,
          textHaloWidth: 1.5,
          // Shown whatever other names are there.
          textAllowOverlap: true,
          textIgnorePlacement: true,
        }}
      />
    </GeoJSONSource>
  );
}

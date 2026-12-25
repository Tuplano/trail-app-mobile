// The types MapLibre React Native uses; maplibre-gl's (a newer copy) accept them too.
import type { LayerSpecification, StyleSpecification } from '@maplibre/maplibre-gl-style-spec';

import base from './openfreemap-dark.json';

/**
 * The dark map, made easier to read: OpenFreeMap's own "dark" style is nearly
 * black on black. openfreemap-dark.json is a copy of it (itself forked from
 * OpenMapTiles Dark Matter, see openfreemap-dark.LICENSE.md), and only the
 * colours and line widths below are changed. Tiles, fonts and icons still come
 * from the same addresses, so regions downloaded with the original still draw.
 *
 * These are a map's own colours and not part of the app's theme. Trails are
 * sand coloured so they stand apart from the green track.
 */

/** Paint values to set on a layer. `null` removes that property. */
export type PaintOverrides = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

const BACKGROUND = '#141A13';
/** The dark edge around names and main roads, so they stand out from what's under them. */
const OUTLINE = '#0B100B';
const WOOD = '#1D2F1B';
const GROUND = '#20261E';
const BUILDING = '#2A3227';
const EDGE = '#3C4638';
const MINOR_ROAD = '#566050';
const RAIL = '#59624F';
const BORDER = '#7B8672';
const NAME = '#D5DDCB';

/** A line width that grows with the zoom level: pairs of zoom, width. */
const widthByZoom = (...stops: number[]) =>
  ['interpolate', ['exponential', 1.4], ['zoom'], ...stops];

const PLACE_NAME = {
  'text-color': NAME,
  'text-halo-color': OUTLINE,
  'text-halo-width': 1.4,
  'text-halo-blur': 0,
};

const PLACE_LAYERS = [
  'place_other',
  'place_suburb',
  'place_village',
  'place_town',
  'place_city',
  'place_city_large',
  'place_state',
  'place_country_other',
  'place_country_minor',
  'place_country_major',
];

export const DARK_MAP_PAINT: PaintOverrides = {
  background: { 'background-color': BACKGROUND },
  water: { 'fill-color': '#1F3B4D' },
  waterway: { 'line-color': '#3A6A87', 'line-width': widthByZoom(8, 0.6, 14, 1.6, 20, 6) },
  water_name: { 'text-color': '#9CC4DB', 'text-halo-color': OUTLINE, 'text-halo-width': 1.2 },
  landuse_residential: { 'fill-color': GROUND, 'fill-opacity': 0.7 },
  // The wood's picture pattern would be drawn instead of the colour.
  landcover_wood: { 'fill-color': WOOD, 'fill-pattern': null, 'fill-opacity': 0.9 },
  landuse_park: { 'fill-color': WOOD, 'fill-opacity': 0.6 },
  building: { 'fill-color': BUILDING, 'fill-outline-color': EDGE },
  highway_path: {
    'line-color': '#C9A873',
    'line-opacity': 1,
    'line-dasharray': [2, 1.2],
    'line-width': widthByZoom(12, 0.9, 15, 1.8, 20, 6),
  },
  highway_minor: {
    'line-color': MINOR_ROAD,
    'line-opacity': 1,
    'line-width': widthByZoom(10, 0.4, 13, 1.4, 16, 4, 20, 18),
  },
  highway_major_casing: { 'line-color': OUTLINE },
  highway_major_inner: { 'line-color': '#78836F' },
  highway_major_subtle: { 'line-color': MINOR_ROAD },
  highway_motorway_casing: { 'line-color': OUTLINE },
  highway_motorway_inner: { 'line-color': '#929D87' },
  highway_motorway_subtle: { 'line-color': MINOR_ROAD },
  railway: { 'line-color': RAIL },
  railway_minor: { 'line-color': RAIL },
  railway_transit: { 'line-color': RAIL },
  'aeroway-taxiway': { 'line-color': EDGE },
  'aeroway-runway-casing': { 'line-color': RAIL },
  'aeroway-runway': { 'line-color': BUILDING },
  'aeroway-area': { 'fill-color': GROUND },
  highway_name_other: {
    'text-color': '#C3CCB9',
    'text-halo-color': OUTLINE,
    'text-halo-width': 1.3,
  },
  highway_name_motorway: { 'text-color': NAME },
  boundary_state: { 'line-color': RAIL },
  'boundary_country_z0-4': { 'line-color': BORDER },
  'boundary_country_z5-': { 'line-color': BORDER },
  ...Object.fromEntries(PLACE_LAYERS.map((id) => [id, PLACE_NAME])),
};

/** A copy of `style` with the paint changes made. `style` itself is left as it was. */
export function applyPaint(style: StyleSpecification, overrides: PaintOverrides): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) => {
      const changes = overrides[layer.id];
      if (!changes) return layer;
      const paint = Object.entries({ ...layer.paint, ...changes }).filter(([, v]) => v !== null);
      return { ...layer, paint: Object.fromEntries(paint) } as LayerSpecification;
    }),
  };
}

/** The dark style as the app draws it. */
export const DARK_MAP_STYLE = applyPaint(base as unknown as StyleSpecification, DARK_MAP_PAINT);

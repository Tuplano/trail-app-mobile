import {
  INKS,
  LAYOUTS,
  OUTLINES,
  SMALL_AREAS,
  stampKind,
  type StampKind,
  stampTilt,
  wordsBlock,
} from '../stamp-shapes';

const KINDS = Object.keys(OUTLINES) as StampKind[];

it('gives every kind of badge its own shape', () => {
  expect(new Set(KINDS.map((kind) => OUTLINES[kind].edge)).size).toBe(KINDS.length);
  for (const kind of KINDS) {
    expect(INKS[kind]).toBeDefined();
    expect(SMALL_AREAS[kind]).toBeDefined();
  }
});

it('takes a shape from the badge type, or its code before the list loads', () => {
  expect(stampKind('peak_mt_pulag', 'peak')).toBe('peak');
  expect(stampKind('long_hike_15km', 'single_hike_distance')).toBe('distance');
  expect(stampKind('climb_500m', 'single_hike_elevation')).toBe('climb');
  expect(stampKind('altitude_1500', 'max_altitude')).toBe('altitude');
  expect(stampKind('night_owl', 'night_hike')).toBe('night');
  expect(stampKind('streak_4w', 'streak')).toBe('streak');

  expect(stampKind('peak_mt_pulag')).toBe('peak');
  expect(stampKind('night_owl')).toBe('night');
  expect(stampKind('sunrise')).toBe('sunrise');
  expect(stampKind('climb_500m')).toBe('climb');
  expect(stampKind('altitude_1500')).toBe('altitude');
  expect(stampKind('streak_12w')).toBe('streak');
  expect(stampKind('long_hike_25km')).toBe('distance');
  expect(stampKind('summit_0198c9a21b2c7def8abc0123456789ab')).toBe('peak');
});

it('leans each stamp a few degrees, the same way every time', () => {
  const codes = ['sunrise', 'night_owl', 'distance:4', 'peak_mt_apo', 'streak_4w'];
  for (const code of codes) {
    expect(stampTilt(code)).toBe(stampTilt(code));
    expect(Math.abs(stampTilt(code))).toBeGreaterThanOrEqual(3);
    expect(Math.abs(stampTilt(code))).toBeLessThanOrEqual(6);
  }
  // Not all leaning alike.
  expect(new Set(codes.map(stampTilt)).size).toBeGreaterThan(1);
});

it('leaves the trail room above a name on two lines', () => {
  for (const layout of Object.values(LAYOUTS)) {
    const one = wordsBlock(layout, 1, layout.size);
    const two = wordsBlock(layout, 2, layout.size);
    expect(two.area.height).toBeLessThan(one.area.height);
    expect(two.area.height).toBeGreaterThan(30);
    expect(two.area.y + two.area.height).toBeLessThan(two.ruleY);
    expect(two.ruleY).toBeLessThan(two.nameY[0]);
    expect(two.nameY[1]).toBeLessThan(two.dateY);
  }
});

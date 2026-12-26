import type { Place } from '@/features/map-search/place-search';

import { handOver, latestLook, type MapLook, placeTarget, sameLook } from '../map-look';

const SPOT: [number, number] = [120.9, 16.59];
const FAR: MapLook = { center: [121.5, 17], zoom: 12, following: false };
const FOLLOWING: MapLook = { center: [120.8, 16.5], zoom: 16, following: true };

const place = (over: Partial<Place> = {}): Place => ({
  id: 'N1',
  name: 'Mt. Pulag',
  detail: '',
  lat: 16.594,
  lng: 120.898,
  bounds: null,
  ...over,
});

describe('placeTarget', () => {
  const size = { width: 393, height: 450 };

  it('shows the surroundings of a point', () => {
    expect(placeTarget(place(), size)).toEqual({ center: [120.898, 16.594], zoom: 13 });
  });

  it('fits an area in the map', () => {
    // One degree is 512 / 360 points at zoom 0, and 333 fit across: 2^7.87.
    const { center, zoom } = placeTarget(place({ bounds: [120, 16.4, 121, 16.6] }), size);
    expect(center[0]).toBeCloseTo(120.5);
    expect(center[1]).toBeCloseTo(16.5);
    expect(zoom).toBeCloseTo(7.87, 1);
    // A tall one is limited by the height.
    expect(placeTarget(place({ bounds: [120, 16, 120.1, 17] }), size).zoom).toBeLessThan(8);
  });

  it('comes no closer than needed for a tiny area, or before the size is known', () => {
    const camp = place({ bounds: [120.906, 16.583, 120.907, 16.584] });
    expect(placeTarget(camp, size).zoom).toBe(15);
    expect(Number.isFinite(placeTarget(camp, { width: 0, height: 0 }).zoom)).toBe(true);
  });

  it('handles an area across the 180° line', () => {
    const { center, zoom } = placeTarget(place({ bounds: [177, -19, -178, -15] }), size);
    expect(center[0]).toBeCloseTo(179.5);
    expect(zoom).toBeGreaterThan(5);
  });
});

describe('handOver', () => {
  it('opens on the hiker while following, with the same zoom', () => {
    expect(handOver(FOLLOWING, SPOT)).toEqual({ center: SPOT, zoom: 16, following: true });
  });

  it('stays at the place otherwise', () => {
    expect(handOver(FAR, SPOT)).toBe(FAR);
    expect(handOver(FOLLOWING, null)).toBe(FOLLOWING);
    expect(handOver(null, SPOT)).toBeNull();
  });
});

describe('latestLook', () => {
  it('ignores the steps of following, but not a new zoom or dragging away', () => {
    expect(latestLook(FOLLOWING, { ...FOLLOWING, center: SPOT })).toBe(FOLLOWING);
    const closer = { ...FOLLOWING, zoom: 17 };
    expect(latestLook(FOLLOWING, closer)).toBe(closer);
    expect(latestLook(FOLLOWING, FAR)).toBe(FAR);
    expect(latestLook(null, FAR)).toBe(FAR);
  });
});

describe('sameLook', () => {
  it('compares the center only when not following', () => {
    expect(sameLook(FOLLOWING, { ...FOLLOWING, center: SPOT })).toBe(true);
    expect(sameLook(FAR, { ...FAR })).toBe(true);
    expect(sameLook(FAR, { ...FAR, center: SPOT })).toBe(false);
    expect(sameLook(FAR, { ...FAR, zoom: 13 })).toBe(false);
    expect(sameLook(FAR, { ...FAR, following: true })).toBe(false);
  });
});

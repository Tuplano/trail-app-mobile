import { isInFront, pointsApart, to3DZoom, toFlatZoom } from '../live-3d-camera';

const center: [number, number] = [120.9, 16.6];

describe('pointsApart', () => {
  it('counts east as right and north as up', () => {
    const { x, y } = pointsApart(center, [120.91, 16.61], 13);
    expect(x).toBeCloseTo(116.5, 0);
    expect(y).toBeLessThan(-116.5); // Mercator stretches it a little.
    expect(y).toBeGreaterThan(-125);
  });

  it('doubles with each zoom level', () => {
    const at = (zoom: number) => pointsApart(center, [120.91, 16.6], zoom).x;
    expect(at(14)).toBeCloseTo(2 * at(13), 6);
  });
});

describe('isInFront', () => {
  const camera = { center, zoom: 13.3, pitch: 70, bearing: 0, height: 800 };
  const south: [number, number] = [120.9, 16.4];
  const north: [number, number] = [120.9, 16.8];

  it('is true for the middle and far ahead', () => {
    expect(isInFront(center, camera)).toBe(true);
    expect(isInFront(north, camera)).toBe(true);
  });

  it('is false behind the camera, whichever way it faces', () => {
    expect(isInFront(south, camera)).toBe(false);
    expect(isInFront(south, { ...camera, bearing: 180 })).toBe(true);
    expect(isInFront(north, { ...camera, bearing: 180 })).toBe(false);
    expect(isInFront([121.1, 16.6], { ...camera, bearing: -90 })).toBe(false);
  });

  it('is always true from right above', () => {
    expect(isInFront(south, { ...camera, pitch: 0 })).toBe(true);
  });
});

describe('the zoom of both maps', () => {
  it('is the same from afar, and further back in 3D close in', () => {
    expect(to3DZoom(11)).toBe(11);
    expect(to3DZoom(13)).toBe(13);
    expect(to3DZoom(16)).toBeCloseTo(14.2);
  });

  it('comes back as it was', () => {
    for (const zoom of [9, 12.4, 13, 14.7, 16, 18.5]) {
      expect(toFlatZoom(to3DZoom(zoom))).toBeCloseTo(zoom);
    }
  });

  it('stays within what each map can show', () => {
    expect(to3DZoom(3)).toBe(9);
    expect(toFlatZoom(17)).toBe(20);
  });
});

import {
  heightZoom,
  highestIn,
  landRamp,
  smoothProfile,
  terrariumHeight,
  tileSpot,
} from '../terrain-heights';

describe('land heights from tiles', () => {
  it('finds the tile and pixel of a place', () => {
    expect(tileSpot(0, 0, 0)).toEqual({ x: 0, y: 0, px: 128, py: 128 });
    // Mount Batulao.
    expect(tileSpot(120.8023782, 14.0399434, 14)).toMatchObject({ x: 13689, y: 7546 });
    // Past 180 is the other side of the map.
    expect(tileSpot(180.01, 10, 10)).toEqual(tileSpot(-179.99, 10, 10));
    expect(tileSpot(0, 90, 3).y).toBe(0);
  });

  it('reads heights from colours', () => {
    expect(terrariumHeight(128, 0, 0)).toBe(0);
    expect(terrariumHeight(131, 43, 128)).toBe(811.5);
    expect(terrariumHeight(127, 254, 0)).toBe(-2);
    expect(terrariumHeight(0, 0, 0)).toBeNull(); // no data
  });

  it('uses less detail for a route over many tiles', () => {
    const short = [
      { lng: 121, lat: 14 },
      { lng: 121.01, lat: 14 },
    ];
    const long = Array.from({ length: 400 }, (_, i) => ({ lng: 121 + i * 0.01, lat: 14 }));
    expect(heightZoom(short, 14)).toBe(14);
    expect(heightZoom(long, 14)).toBeLessThan(12);
  });

  it('finds the highest point of a tile, past parts without data', () => {
    const pixels = [128, 10, 0, 255, 0, 0, 0, 255, 139, 106, 0, 255, 127, 0, 0, 255];
    expect(highestIn(new Uint8ClampedArray(pixels))).toBe(2922);
    expect(highestIn(new Uint8ClampedArray([0, 0, 0, 255]))).toBe(0);
  });

  it('smooths the steps but keeps both ends', () => {
    expect(smoothProfile([10, 10, 40, 10, 10], 1)).toEqual([10, 20, 20, 20, 10]);
    expect(smoothProfile([7])).toEqual([7]);
  });

  it('stretches the colours for a high hike only', () => {
    const colors = [
      [0, 'green'],
      [800, 'rock'],
    ] as const;
    expect(landRamp(colors, 300)).toEqual([0, 'green', 800, 'rock']);
    expect(landRamp(colors, 2400)).toEqual([0, 'green', 2400, 'rock']);
  });
});

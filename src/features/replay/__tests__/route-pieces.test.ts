import { hasRoute, piecesOf } from '../route-pieces';

describe('piecesOf', () => {
  it('reads one line, several, or none', () => {
    expect(piecesOf(null)).toEqual([]);
    expect(piecesOf({ type: 'LineString', coordinates: [[121, 14]] })).toEqual([
      [{ lng: 121, lat: 14 }],
    ]);
    const cut = piecesOf({ type: 'MultiLineString', coordinates: [[[1, 2]], [[3, 4]]] });
    expect(cut).toEqual([[{ lng: 1, lat: 2 }], [{ lng: 3, lat: 4 }]]);
  });
});

describe('hasRoute', () => {
  it('needs a piece that goes somewhere', () => {
    const a = { lng: 1, lat: 1 };
    const b = { lng: 1, lat: 2 };
    expect(hasRoute([])).toBe(false);
    expect(hasRoute([[a]])).toBe(false);
    // Two pieces of one spot each are still nothing to walk along.
    expect(hasRoute([[a, a], [b]])).toBe(false);
    expect(hasRoute([[a], [a, b]])).toBe(true);
  });
});

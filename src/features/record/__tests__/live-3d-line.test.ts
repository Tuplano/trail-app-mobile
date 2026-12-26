import { thinLine } from '../live-3d-line';

const path = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ lng: 120 + i / 10_000, lat: 16 }));
const asIndex = (line: [number, number][]) => line.map(([lng]) => Math.round((lng - 120) * 10_000));

describe('thinLine', () => {
  it('keeps a short line whole', () => {
    expect(thinLine([])).toEqual([]);
    expect(thinLine(path(1500))).toHaveLength(1500);
  });

  it('keeps a very long one small, with its first, last and newest points', () => {
    for (const count of [1501, 5000, 40_000]) {
      const kept = asIndex(thinLine(path(count)) as [number, number][]);
      expect(kept.length).toBeLessThanOrEqual(1500);
      expect(kept[0]).toBe(0);
      expect(kept.slice(-200)).toEqual(Array.from({ length: 200 }, (_, i) => count - 200 + i));
    }
  });

  it('keeps the same older points as the line grows', () => {
    const before = asIndex(thinLine(path(5000)) as [number, number][]);
    const after = new Set(asIndex(thinLine(path(5010)) as [number, number][]));
    expect(before.filter((i) => i < 4800).every((i) => after.has(i))).toBe(true);
  });

  it('sends no more decimals than anyone can see', () => {
    expect(thinLine([{ lng: 120.12345678901, lat: 16.98765432101 }])).toEqual([
      [120.123457, 16.987654],
    ]);
  });
});

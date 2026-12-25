import { applyPaint, DARK_MAP_PAINT, DARK_MAP_STYLE } from '../dark-map';
import base from '../openfreemap-dark.json';

type Style = Parameters<typeof applyPaint>[0];

const original = base as unknown as Style;

const paintOf = (id: string) =>
  (DARK_MAP_STYLE.layers.find((layer) => layer.id === id) as { paint: Record<string, unknown> })
    .paint;

/** How strongly two "#RRGGBB" colours differ, 1 to 21, as WCAG measures it. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('dark map', () => {
  it('only changes layers the style has', () => {
    const ids = original.layers.map((layer) => layer.id);
    expect(Object.keys(DARK_MAP_PAINT).filter((id) => !ids.includes(id))).toEqual([]);
  });

  it('leaves the style it starts from as it was', () => {
    const before = JSON.stringify(original);
    applyPaint(original, DARK_MAP_PAINT);
    expect(JSON.stringify(original)).toBe(before);
  });

  // Downloaded regions hold the original's tiles, fonts and icons.
  it('loads the same tiles, fonts and icons as the original', () => {
    expect(DARK_MAP_STYLE.sources).toEqual(original.sources);
    expect(DARK_MAP_STYLE.glyphs).toBe(original.glyphs);
    expect(DARK_MAP_STYLE.sprite).toEqual(original.sprite);
  });

  it('draws woods in a plain colour', () => {
    expect(paintOf('landcover_wood')).not.toHaveProperty('fill-pattern');
  });

  it('makes trails, minor roads and place names stand out', () => {
    const background = paintOf('background')['background-color'] as string;
    const against = (id: string, key: string) => contrast(paintOf(id)[key] as string, background);

    expect(against('highway_path', 'line-color')).toBeGreaterThanOrEqual(4.5);
    expect(against('highway_minor', 'line-color')).toBeGreaterThanOrEqual(2);
    expect(against('place_village', 'text-color')).toBeGreaterThanOrEqual(4.5);
  });
});

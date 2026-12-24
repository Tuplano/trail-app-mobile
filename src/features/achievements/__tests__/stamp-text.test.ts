import {
  arcText,
  fitText,
  MONO_WIDTH,
  RIM,
  RIM_MIN_SIZE,
  rimName,
  textWidth,
} from '../stamp-text';

const LONG_NAMES = [
  'MOUNT GUITING-GUITING',
  'WHERE SHOOTING STARS BURN',
  'HO CHI MINH CITY',
  'A MARATHON IN ONE HIKE',
  'TOP OF THE STRATOSPHERE',
  'EVEREST BASE CAMP',
  '1,000 M UP IN ONE HIKE',
];

const widest = (lines: string[], size: number, spacing: number) =>
  Math.max(...lines.map((line) => textWidth(line, size, size * spacing)));

describe('textWidth', () => {
  it("adds up the face's letters, and the spacing between them", () => {
    expect(textWidth('MM', 10)).toBeCloseTo(2 * textWidth('M', 10));
    expect(textWidth('M', 10)).toBeGreaterThan(textWidth('I', 10));
    expect(textWidth('AB', 10, 2)).toBeCloseTo(textWidth('AB', 10) + 2);
    expect(textWidth('', 10, 2)).toBe(0);
  });

  it('gives a letter it has no width for about a capital', () => {
    expect(textWidth('Ñ', 10)).toBe(6.5);
  });

  it('knows a curly apostrophe is narrow', () => {
    expect(textWidth('’', 10)).toBe(textWidth("'", 10));
  });

  it('knows the mono face is even', () => {
    expect(MONO_WIDTH).toBe(0.6);
  });
});

describe('fitText', () => {
  it('keeps a short name on one line at full size', () => {
    expect(fitText('CUBAO', { width: 140, maxSize: 18, maxLines: 2 })).toEqual({
      size: 18,
      lines: ['CUBAO'],
    });
  });

  it.each(LONG_NAMES)('keeps "%s" inside the stamp', (name) => {
    for (const width of [108, 122, 140, 156]) {
      const fit = fitText(name, { width, maxSize: 17, maxLines: 2, spacing: 0.05 });
      expect(widest(fit.lines, fit.size, 0.05)).toBeLessThanOrEqual(width + 0.01);
      expect(fit.lines.length).toBeLessThanOrEqual(2);
      // Still readable, and no letter lost.
      expect(fit.size).toBeGreaterThanOrEqual(9);
      expect(fit.lines.join('').replace(/[ -]/g, '')).toBe(name.replace(/[ -]/g, ''));
    }
  });

  it('wraps a long name into even lines instead of shrinking it away', () => {
    const fit = fitText('WHERE SHOOTING STARS BURN', { width: 140, maxSize: 17, maxLines: 2 });
    expect(fit.lines).toEqual(['WHERE SHOOTING', 'STARS BURN']);
    const one = fitText('WHERE SHOOTING STARS BURN', { width: 140, maxSize: 17 });
    expect(fit.size).toBeGreaterThan(one.size);
  });

  it('may break after a hyphen', () => {
    expect(fitText('GUITING-GUITING', { width: 70, maxSize: 17, maxLines: 2 }).lines).toEqual([
      'GUITING-',
      'GUITING',
    ]);
  });

  it('shrinks a single word that is too long for any line', () => {
    const fit = fitText('STRATOSPHERE', { width: 40, maxSize: 17, maxLines: 3 });
    expect(fit.lines).toEqual(['STRATOSPHERE']);
    expect(widest(fit.lines, fit.size, 0)).toBeLessThanOrEqual(40.01);
  });
});

describe('arcText', () => {
  const options = { radius: 74, maxSize: 18, maxDegrees: 204, spacing: 0.1 };

  it('centers the letters, left to right', () => {
    const { letters } = arcText('AHA', options);
    expect(letters.map((l) => l.char).join('')).toBe('AHA');
    expect(letters[0].angle).toBeLessThan(letters[1].angle);
    expect(letters[1].angle).toBeCloseTo(0);
    expect(letters[2].angle).toBeCloseTo(-letters[0].angle);
  });

  it('leaves a gap for a space without drawing it', () => {
    const { letters } = arcText('A A', options);
    expect(letters).toHaveLength(2);
    expect(letters[1].angle - letters[0].angle).toBeGreaterThan(
      arcText('AA', options).letters[1].angle * 2,
    );
  });

  it.each(['MOUNT GUITING-GUITING', 'MOUNT PULAG', 'MOUNT KALATUNGAN MOUNTAIN RANGE'])(
    'keeps "%s" within its part of the circle',
    (name) => {
      const { letters, size } = arcText(name, options);
      for (const { angle } of letters) expect(Math.abs(angle)).toBeLessThanOrEqual(102);
      expect(size).toBeLessThanOrEqual(18);
    },
  );
});

describe('rimName', () => {
  it.each([
    ['Dit', 'Dit'],
    ['Mount Pa’Pa', 'Mount Pa’Pa'],
    ['Mount Camalobagoan (Asluman)', 'Mount Camalobagoan (Asluman)'],
    ['Unnamed volcano (Ibugos)', 'Unnamed volcano (Ibugos)'],
    ['Mount Naliwatan (Tres Marias Peak 3)', 'Mount Naliwatan'],
    ['Camagsingalan Natural Stone Bridge', 'Camagsingalan Natural Stone…'],
    ['Mount Kalatungan Twin Peaks North', 'Mt. Kalatungan Twin Peaks North'],
  ])('writes "%s" as "%s", big enough to read', (name, written) => {
    expect(rimName(name)).toBe(written);
    const { size } = arcText(written.toUpperCase(), RIM);
    expect(size).toBeGreaterThanOrEqual(RIM_MIN_SIZE);
  });

  it('keeps a single long word whole, shrunk to fit', () => {
    const word = 'Pinagkamaligangmalakingbundok';
    expect(rimName(word)).toBe(word);
    const { size } = arcText(word.toUpperCase(), RIM);
    expect(textWidth(word.toUpperCase(), size, size * RIM.spacing)).toBeLessThanOrEqual(
      (RIM.radius * RIM.maxDegrees * Math.PI) / 180 + 0.01,
    );
  });
});

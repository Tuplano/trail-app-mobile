/**
 * Fitting words onto a stamp. SVG text neither wraps nor shrinks by itself,
 * so it is measured here with the stamp face's own letter widths.
 */

/** Baloo 2 Bold advance widths for ' ' to '~', in thousandths of the font size. */
const WIDTHS = [
  200, 286, 376, 703, 555, 793, 664, 200, 293, 293, 339, 546, 219, 362, 215, 334, 600, 384, 519,
  515, 589, 526, 556, 476, 562, 557, 241, 251, 486, 511, 484, 489, 1052, 619, 614, 575, 663, 544,
  528, 658, 668, 295, 406, 603, 510, 793, 674, 700, 578, 701, 604, 544, 548, 660, 622, 849, 599,
  568, 559, 295, 355, 305, 482, 498, 302, 533, 580, 486, 577, 542, 423, 558, 577, 272, 276, 539,
  275, 840, 575, 578, 576, 577, 404, 481, 391, 574, 533, 776, 513, 536, 478, 324, 274, 324, 490,
];

/** For a letter outside the table (a peak name with an accent): about a capital's width. */
const OTHER_WIDTH = 650;

/** JetBrains Mono, the dates and numbers: every letter is as wide. */
export const MONO_WIDTH = 0.6;

const charWidth = (char: string) =>
  // A curly apostrophe ("Mount Pa’Pa") is as narrow as the straight one.
  (WIDTHS[(char === '’' ? "'" : char).charCodeAt(0) - 32] ?? OTHER_WIDTH) / 1000;

/** How wide the words are at this size, with `spacing` between letters. */
export function textWidth(text: string, size: number, spacing = 0): number {
  let width = 0;
  for (const char of text) width += charWidth(char) * size;
  return width + spacing * Math.max(0, [...text].length - 1);
}

/** Places a line may break: between words, and after a hyphen ("Guiting-/Guiting"). */
const pieces = (text: string) => text.split(/(?<=[ -])/);

/**
 * The words split into at most `count` lines so that the longest line is as
 * short as it can be. Names are a handful of words, so every split is tried.
 */
function balance(text: string, count: number): string[] {
  const parts = pieces(text);
  let best: string[] = [text];
  let bestWidth = textWidth(text, 1);
  const split = (from: number, lines: string[]) => {
    if (from === parts.length) {
      const width = Math.max(...lines.map((line) => textWidth(line, 1)));
      if (width < bestWidth - 1e-9) [best, bestWidth] = [lines, width];
      return;
    }
    if (lines.length === count) return;
    for (let to = from + 1; to <= parts.length; to++) {
      split(to, [...lines, parts.slice(from, to).join('').trimEnd()]);
    }
  };
  split(0, []);
  return best;
}

export type Fit = { size: number; lines: string[] };

// A second line is worth it once one line would get smaller than this share
// of the full size.
const SMALL_ENOUGH = 0.8;

/**
 * The biggest size, up to `maxSize`, at which the words fit `width` in at
 * most `maxLines` lines. One line is kept while it stays nearly full size.
 * Words too long for any size still shrink until they fit: nothing ever
 * crosses a stamp's border.
 */
export function fitText(
  text: string,
  {
    width,
    maxSize,
    maxLines = 1,
    spacing = 0,
  }: { width: number; maxSize: number; maxLines?: number; spacing?: number },
): Fit {
  let best: Fit | undefined;
  for (let count = 1; count <= maxLines; count++) {
    const lines = balance(text, count);
    // Width grows in step with the size (letter spacing is a share of it).
    const widest = Math.max(
      ...lines.map((line) => textWidth(line, 1) + spacing * Math.max(0, line.length - 1)),
    );
    const size = Math.min(maxSize, widest > 0 ? width / widest : maxSize);
    if (!best || size > best.size + 1e-9) best = { size, lines };
    if (size >= maxSize * SMALL_ENOUGH) return { size, lines };
  }
  return best!;
}

/** One letter on a curve: how many degrees from the middle of the arc it stands. */
export type ArcLetter = { char: string; angle: number };

/**
 * Sets words along a circle, letter by letter, centered. A positive angle is
 * to the right of the middle. The size shrinks until the words take no more
 * than `maxDegrees` of the circle.
 *
 * Letter by letter rather than SVG's textPath: react-native-svg places
 * textPath text with its own measuring on Android, so this way the phone
 * draws exactly what was fitted.
 */
export function arcText(
  text: string,
  {
    radius,
    maxSize,
    maxDegrees,
    spacing = 0,
  }: { radius: number; maxSize: number; maxDegrees: number; spacing?: number },
): { size: number; letters: ArcLetter[] } {
  const room = (radius * maxDegrees * Math.PI) / 180;
  const unit = textWidth(text, 1, spacing);
  const size = Math.min(maxSize, unit > 0 ? room / unit : maxSize);
  const total = textWidth(text, size, spacing * size);
  let at = -total / 2;
  const letters: ArcLetter[] = [];
  for (const char of text) {
    const width = charWidth(char) * size;
    if (char !== ' ') {
      letters.push({ char, angle: (((at + width / 2) / radius) * 180) / Math.PI });
    }
    at += width + spacing * size;
  }
  return { size, letters };
}

/** The ring a peak's name runs round, for arcText. */
export const RIM = { radius: 74, maxSize: 18, maxDegrees: 204, spacing: 0.1 };
// Smaller than this, in the 200 box, is hard to read on a phone.
export const RIM_MIN_SIZE = 13;

const rimFits = (text: string) =>
  arcText(text.toUpperCase(), RIM).size >= RIM_MIN_SIZE;

/**
 * A peak's name as it goes on the stamp. Some are too long for the ring, so
 * it drops a "(...)" at the end, then writes "Mount" as "Mt.", then ends
 * after the last word that fits. Only the drawing is shortened: the words
 * beside a stamp and for screen readers keep the whole name.
 */
export function rimName(name: string): string {
  if (rimFits(name)) return name;
  const plain = name.replace(/\s*\([^()]*\)\s*$/, '') || name;
  if (rimFits(plain)) return plain;
  const short = plain.replace(/^Mount /i, 'Mt. ');
  if (rimFits(short)) return short;
  const words = short.split(' ');
  while (words.length > 1) {
    words.pop();
    const cut = `${words.join(' ')}…`;
    if (rimFits(cut)) return cut;
  }
  // One very long word: arcText shrinks it until it fits.
  return short;
}

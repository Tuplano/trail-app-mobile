/**
 * The shapes of the stamps, drawn in a 200 by 200 box. A stamp's shape says
 * what kind of thing it is, so no two kinds share one.
 */

export type StampKind =
  | 'peak'
  | 'sunrise'
  | 'night'
  | 'distance'
  | 'climb'
  | 'altitude'
  | 'streak'
  | 'track';

export type Ink = 'inkMoss' | 'inkSun' | 'inkBone';

const TYPES: Record<string, StampKind> = {
  peak: 'peak',
  sunrise: 'sunrise',
  night_hike: 'night',
  single_hike_distance: 'distance',
  total_distance: 'distance',
  single_hike_elevation: 'climb',
  total_elevation: 'climb',
  max_altitude: 'altitude',
  streak: 'streak',
  hike_count: 'streak',
};

const CODES: [start: string, kind: StampKind][] = [
  ['peak_', 'peak'],
  // A peak with no badge of its own.
  ['summit_', 'peak'],
  ['sunrise', 'sunrise'],
  ['night', 'night'],
  ['climb_', 'climb'],
  ['altitude_', 'altitude'],
  ['streak_', 'streak'],
];

/** A badge's shape, from its type; from its code until the badge list has loaded. */
export function stampKind(code: string, type?: string): StampKind {
  const known = type === undefined ? undefined : TYPES[type];
  return known ?? CODES.find(([start]) => code.startsWith(start))?.[1] ?? 'distance';
}

export const INKS: Record<StampKind, Ink> = {
  peak: 'inkMoss',
  sunrise: 'inkSun',
  night: 'inkMoss',
  distance: 'inkBone',
  climb: 'inkSun',
  altitude: 'inkBone',
  streak: 'inkMoss',
  track: 'inkSun',
};

/**
 * A few degrees of lean, as if pressed by hand: always the same for the same
 * code, so a stamp never moves between one look and the next.
 */
export function stampTilt(code: string): number {
  let hash = 0;
  for (const char of code) hash = (hash * 31 + char.charCodeAt(0)) % 100_003;
  const tilts = [-6, -5, -4, -3, 3, 4, 5, 6];
  return tilts[hash % tilts.length];
}

const n = (value: number) => Math.round(value * 10) / 10;

/** A circle with a wavy edge. */
function scallop(radius: number, wave: number, waves: number): string {
  const points = Array.from({ length: waves * 8 }, (_, i) => {
    const angle = (i / (waves * 8)) * 2 * Math.PI;
    const r = radius + wave * Math.cos(waves * angle);
    return `${n(100 + r * Math.cos(angle))} ${n(100 + r * Math.sin(angle))}`;
  });
  return `M${points.join(' L')} Z`;
}

/** A square with half-round bites along each side, like a postage stamp's edge. */
function perforated(from: number, to: number, bites: number, r: number): string {
  const gap = (to - from - bites * 2 * r) / (bites + 1);
  const corners: [number, number][] = [
    [from, from],
    [to, from],
    [to, to],
    [from, to],
  ];
  let d = `M${from} ${from}`;
  corners.forEach(([x, y], side) => {
    const [nextX, nextY] = corners[(side + 1) % 4];
    const [dx, dy] = [(nextX - x) / (to - from), (nextY - y) / (to - from)];
    for (let i = 0; i < bites; i++) {
      const start = gap + i * (2 * r + gap);
      d += ` L${n(x + dx * start)} ${n(y + dy * start)}`;
      // Swept the other way from the way round, so the bite goes inward.
      d += ` A${r} ${r} 0 0 0 ${n(x + dx * (start + 2 * r))} ${n(y + dy * (start + 2 * r))}`;
    }
    d += ` L${nextX} ${nextY}`;
  });
  return `${d} Z`;
}

const circle = (r: number) =>
  `M${100 - r} 100 A${r} ${r} 0 1 1 ${100 + r} 100 A${r} ${r} 0 1 1 ${100 - r} 100 Z`;

const oval = (rx: number, ry: number) =>
  `M${100 - rx} 100 A${rx} ${ry} 0 1 1 ${100 + rx} 100 A${rx} ${ry} 0 1 1 ${100 - rx} 100 Z`;

/** Each kind's border, and the thinner line inside it. The night stamp is filled instead. */
export const OUTLINES: Record<StampKind, { edge: string; inner?: string }> = {
  peak: { edge: circle(94), inner: circle(66) },
  sunrise: { edge: 'M14 184 V94 A86 86 0 0 1 186 94 V184 Z' },
  night: { edge: scallop(90, 3.6, 18) },
  distance: { edge: 'M16 34 H184 V166 H16 Z', inner: 'M22 40 H178 V160 H22 Z' },
  climb: {
    edge: 'M100 10 L186 70 V186 H14 V70 Z',
    inner: 'M100 19 L178 74 V178 H22 V74 Z',
  },
  altitude: { edge: oval(82, 95), inner: oval(74, 87) },
  streak: { edge: perforated(18, 182, 6, 7), inner: 'M31 31 H169 V169 H31 Z' },
  track: {
    edge: 'M40 30 H160 A24 24 0 0 0 184 54 V146 A24 24 0 0 0 160 170 H40 A24 24 0 0 0 16 146 V54 A24 24 0 0 0 40 30 Z',
    inner:
      'M45 37 H155 A30 30 0 0 0 177 59 V141 A30 30 0 0 0 155 163 H45 A30 30 0 0 0 23 141 V59 A30 30 0 0 0 45 37 Z',
  },
};

export type Area = { x: number; y: number; width: number; height: number };

/**
 * Where the words go on the kinds that have them at the bottom (a peak's run
 * round its rim instead). The name sits on the date, and the trail gets what
 * is left above, so a name on two lines only makes the trail a little smaller.
 */
type WordsLayout = {
  /** The date's baseline. */
  bottom: number;
  width: number;
  size: number;
  dateSize: number;
  /** The trail's box: its top and sides; the words decide where it ends. */
  trail: { x: number; y: number; width: number };
  /** A rule above the words, from x to x. */
  rule?: [from: number, to: number];
};

export const LAYOUTS: Record<Exclude<StampKind, 'peak'>, WordsLayout> = {
  sunrise: {
    bottom: 178,
    width: 156,
    size: 16,
    dateSize: 11.5,
    trail: { x: 40, y: 86, width: 120 },
    rule: [14, 186],
  },
  night: {
    bottom: 160,
    width: 122,
    size: 17,
    dateSize: 11,
    trail: { x: 50, y: 40, width: 100 },
  },
  distance: {
    bottom: 153,
    width: 140,
    size: 17,
    dateSize: 11.5,
    trail: { x: 38, y: 50, width: 124 },
    rule: [22, 178],
  },
  climb: {
    bottom: 171,
    width: 140,
    size: 17,
    dateSize: 11.5,
    trail: { x: 46, y: 50, width: 108 },
    rule: [22, 178],
  },
  altitude: {
    bottom: 160,
    width: 108,
    size: 16,
    dateSize: 11,
    trail: { x: 54, y: 38, width: 92 },
    rule: [30, 170],
  },
  streak: {
    bottom: 160,
    width: 126,
    size: 16,
    dateSize: 11,
    trail: { x: 46, y: 46, width: 108 },
    rule: [31, 169],
  },
  track: {
    bottom: 152,
    width: 138,
    size: 18,
    dateSize: 11.5,
    trail: { x: 44, y: 52, width: 112 },
    rule: [23, 177],
  },
};

/** Where the trail goes when there are no words: the small stamps. */
export const SMALL_AREAS: Record<StampKind, Area> = {
  peak: { x: 50, y: 50, width: 100, height: 100 },
  sunrise: { x: 40, y: 82, width: 120, height: 82 },
  night: { x: 46, y: 46, width: 108, height: 108 },
  distance: { x: 40, y: 56, width: 120, height: 88 },
  climb: { x: 44, y: 68, width: 112, height: 96 },
  altitude: { x: 52, y: 46, width: 96, height: 108 },
  streak: { x: 48, y: 48, width: 104, height: 104 },
  track: { x: 46, y: 56, width: 108, height: 88 },
};

/** The sun's rays above a sunrise stamp's trail. */
export const RAYS = [18, 42, 66, 90, 114, 138, 162].map((degrees) => {
  const angle = (degrees * Math.PI) / 180;
  const at = (r: number) => ({ x: n(100 + r * Math.cos(angle)), y: n(104 - r * Math.sin(angle)) });
  return { from: at(46), to: at(57) };
});

/** Where the words of a stamp go, for this many lines of this size. */
export function wordsBlock(layout: WordsLayout, lines: number, size: number) {
  const dateY = layout.bottom;
  const lastY = dateY - layout.dateSize - 4;
  const lineHeight = size * 1.08;
  const nameY = Array.from({ length: lines }, (_, i) => lastY - (lines - 1 - i) * lineHeight);
  const ruleY = nameY[0] - size * 0.75 - 5;
  return {
    dateY,
    nameY,
    ruleY,
    area: {
      x: layout.trail.x,
      y: layout.trail.y,
      width: layout.trail.width,
      height: ruleY - 8 - layout.trail.y,
    },
  };
}

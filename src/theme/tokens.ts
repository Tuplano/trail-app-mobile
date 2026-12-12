/**
 * Design tokens. The names come from the "Trail Mobile" Claude Design file
 * (--accent-hi → accentHi); the values are the Bakas brand palette: plum
 * backgrounds, peach text and a coral accent. Shades the brand sheet doesn't
 * list (a second text tone, hover and tint fills) are mixed from its colors.
 */

const dark = {
  // Plum: the main background.
  bg: '#2B1B3D',
  // Deep plum: status bar, and the floor under map overlays.
  bgDeep: '#1E1229',
  // Plum card: cards and bottom sheets.
  sheet: '#3A2852',
  surface: '#3A2852',
  // Plum border: raised panels.
  raised: '#4B3768',
  // Peach: main text on dark.
  text: '#FFE8D6',
  text2: '#F0DDD4',
  // Mist: secondary text, stepping down to dim mist for placeholders and timestamps.
  muted: '#CDBFC9',
  muted2: '#BCADC0',
  muted3: '#AC9CB7',
  faint: '#9C8BAE',
  // Plum border, with a quieter line for card edges and a stronger one.
  line: '#4B3768',
  line2: '#45325F',
  line3: '#614B82',
  // Coral: logo sun, buttons, route line.
  accent: '#FF6B4A',
  accentHi: '#FF8566',
  accentText: '#FF9F87',
  accentPressed: '#F25A39',
  // Text and icons on a coral fill: plum, never white.
  onAccent: '#2B1B3D',
  // Coral mixed into plum, for selected and highlighted fills.
  tint: '#44253F',
  tint2: '#552B40',
  accentDim: '#8A3F43',
  hover: '#352346',
  hover2: '#241733',
  stripe1: '#35244B',
  stripe2: '#2E1E42',
  success: '#4CC38A',
  warning: '#FFC24B',
  err: '#FF5C7A',
  errBg: '#4B2546',
  info: '#7CB7FF',
  glass: 'rgba(30,18,41,0.85)',
  glow: 'rgba(255,107,74,0.28)',
  // The switch knob: peach on the dark theme so it reads as part of the brand.
  knob: '#FFE8D6',
  // Dims the screen behind a sheet (comments).
  scrim: 'rgba(30,18,41,0.6)',
};

export type Palette = typeof dark;

const light: Palette = {
  // Light peach: the light-mode background.
  bg: '#FFF6EF',
  bgDeep: '#FFE8D6',
  sheet: '#ffffff',
  surface: '#ffffff',
  raised: '#ffffff',
  // Plum text on light backgrounds.
  text: '#2B1B3D',
  text2: '#3A2852',
  muted: '#574469',
  muted2: '#635177',
  muted3: '#6E5C83',
  faint: '#9C8BAE',
  line: '#EBDCD3',
  line2: '#F3E7DF',
  line3: '#D5C3CA',
  accent: '#FF6B4A',
  // Deep coral: coral text and links on light backgrounds, where plain coral is too faint.
  accentHi: '#B83A1B',
  accentText: '#B83A1B',
  accentPressed: '#F25A39',
  onAccent: '#2B1B3D',
  tint: '#FFE8D6',
  tint2: '#FFD7C4',
  accentDim: '#FFB8A6',
  hover: '#FCEEE5',
  hover2: '#F9E8DD',
  stripe1: '#F5E6DC',
  stripe2: '#FBF0E8',
  success: '#17744A',
  warning: '#875400',
  err: '#D12E4E',
  errBg: '#FBE4E8',
  info: '#2F6FD1',
  glass: 'rgba(255,246,239,0.9)',
  glow: 'rgba(255,107,74,0.22)',
  knob: '#ffffff',
  scrim: 'rgba(30,18,41,0.5)',
};

export const palettes = { dark, light } as const;
export type ColorName = keyof Palette;

/** Font family per weight: custom fonts need one family name per weight in React Native. */
export const fonts = {
  sans: {
    400: 'Inter_400Regular',
    500: 'Inter_500Medium',
    600: 'Inter_600SemiBold',
  },
  // Baloo 2: the Bakas wordmark and headings.
  display: {
    600: 'Baloo2_600SemiBold',
    700: 'Baloo2_700Bold',
    800: 'Baloo2_800ExtraBold',
  },
  mono: {
    400: 'JetBrainsMono_400Regular',
    500: 'JetBrainsMono_500Medium',
  },
} as const;

export const radius = {
  input: 8,
  card: 14,
  pill: 26,
} as const;

/**
 * Rank colours, one per rank code from the API (`ranks.code`). Not in the
 * design file (it has no ranks yet), so set here in its muted spirit: a
 * soft tone for the emblem's edge and icon, and a deep shade of it for the
 * face. The same in both themes.
 */
export const medals = {
  bronze: { tone: '#c38b5f', deep: '#2e1f15' },
  silver: { tone: '#c7ccd2', deep: '#24272b' },
  gold: { tone: '#d9b65c', deep: '#2e2612' },
  platinum: { tone: '#a8c6cf', deep: '#1b282c' },
  diamond: { tone: '#86cfe0', deep: '#112a32' },
  master: { tone: '#b296de', deep: '#241c37' },
  grandmaster: { tone: '#e0877b', deep: '#331a17' },
  legendary: { tone: '#e9a45c', deep: '#332012' },
  mythic: { tone: '#e6cf8f', deep: '#251d38' },
} as const;

export type MedalMaterial = { tone: string; deep: string };

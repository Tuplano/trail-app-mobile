/** Bakas uses moss for actions and a warm sun above the mountain trail. */
const dark = {
  bg: '#0D120D',
  bgDeep: '#080C08',
  sheet: '#161E15',
  surface: '#192217',
  raised: '#243020',
  text: '#F4F7EC',
  text2: '#DFE8D7',
  muted: '#BECBB6',
  muted2: '#AEBDA5',
  muted3: '#A2B199',
  faint: '#95A58B',
  line: '#42503B',
  line2: '#303D2C',
  line3: '#65775B',
  accent: '#A0C374',
  accentHi: '#BADB90',
  accentText: '#CCE9A7',
  accentPressed: '#87AC60',
  onAccent: '#101B0C',
  sun: '#FFB455',
  tint: '#2B3C20',
  tint2: '#374D28',
  accentDim: '#708D52',
  hover: '#222D1E',
  hover2: '#141B11',
  stripe1: '#151D12',
  stripe2: '#10170E',
  success: '#75D7AE',
  warning: '#FFD17C',
  err: '#FF9985',
  errBg: '#41221D',
  info: '#95CAE7',
  glass: 'rgba(8,12,8,0.85)',
  glow: 'rgba(160,195,116,0.22)',
  knob: '#F4F7EC',
  scrim: 'rgba(8,12,8,0.6)',
};

export type Palette = typeof dark;

const light: Palette = {
  bg: '#F5F7EF',
  bgDeep: '#E8EFDF',
  sheet: '#FBFDF7',
  surface: '#FFFFFF',
  raised: '#FFFFFF',
  text: '#131C10',
  text2: '#313F2B',
  muted: '#475640',
  muted2: '#52614B',
  muted3: '#596951',
  faint: '#606F59',
  line: '#CEDAC5',
  line2: '#E0E8DA',
  line3: '#8B9C81',
  accent: '#506F30',
  accentHi: '#405F23',
  accentText: '#324F19',
  accentPressed: '#38561E',
  onAccent: '#FAFFF2',
  sun: '#CA710F',
  tint: '#E6F0D9',
  tint2: '#D6E8C2',
  accentDim: '#879F6A',
  hover: '#EEF4E6',
  hover2: '#E8EFDF',
  stripe1: '#E9EFE2',
  stripe2: '#F1F5EB',
  success: '#116A4E',
  warning: '#805300',
  err: '#AA3727',
  errBg: '#FCEAE3',
  info: '#256187',
  glass: 'rgba(245,247,239,0.9)',
  glow: 'rgba(80,111,48,0.18)',
  knob: '#FFFFFF',
  scrim: 'rgba(8,12,8,0.5)',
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

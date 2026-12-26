import { replayPalette } from '@/features/replay/replay-colors';

/** The theme's colours the 3D map's web page needs, by name: the same as on the flat map. */
export const live3DColors = {
  background: replayPalette.bg,
  text: replayPalette.text,
  line: replayPalette.accentHi,
  /** The soft wide band under the line, and the dot's halo. */
  casing: replayPalette.accent,
  dot: replayPalette.accentHi,
  /** A searched place. */
  pin: replayPalette.sun,
};

export type Live3DColors = typeof live3DColors;

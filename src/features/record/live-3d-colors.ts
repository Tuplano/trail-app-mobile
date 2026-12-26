import { replayPalette } from '@/features/replay/replay-colors';

/** The theme's colours the 3D view's web page needs, by name: the same as on Record's map. */
export const live3DColors = {
  background: replayPalette.bg,
  text: replayPalette.text,
  line: replayPalette.accentHi,
  /** The soft wide band under the line, and the dot's halo. */
  casing: replayPalette.accent,
  dot: replayPalette.accentHi,
};

export type Live3DColors = typeof live3DColors;

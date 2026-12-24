import { palettes } from '@/theme/tokens';

/**
 * The replay is dark in both themes: its map always is, and its title and
 * controls lie on that map.
 */
export const replayPalette = palettes.dark;

/** The theme's colours the replay's map needs, by name, so the web page gets nothing else. */
export const replayColors = {
  background: replayPalette.bg,
  text: replayPalette.text,
  /** The route still to walk. */
  ahead: replayPalette.text,
  /** The route walked so far, and the dot's ring. */
  walked: replayPalette.sun,
  dot: replayPalette.text,
};

export type ReplayColors = typeof replayColors;

/** How long the 3D map gets to show its first view. */
export const LOAD_TIMEOUT_MS = 12_000;

export type MapKind = '3d' | 'simple';

/**
 * Which map shows the replay, and why. `failed`: the 3D one couldn't, so a
 * note says so. The hiker can switch either way at any time.
 */
export type ReplayMode = { map: MapKind; ready: boolean; failed: boolean };

export const START_IN_3D: ReplayMode = { map: '3d', ready: false, failed: false };

export type ModeEvent =
  | { type: 'ready'; map: MapKind }
  /** The page reported an error, crashed, or this phone can't draw 3D. */
  | { type: 'failed' }
  /** LOAD_TIMEOUT_MS have passed since the 3D map was opened. */
  | { type: 'timeout' }
  /** The hiker tapped the 3D / Simple map button. */
  | { type: 'switch' };

export function nextMode(mode: ReplayMode, event: ModeEvent): ReplayMode {
  switch (event.type) {
    case 'ready':
      // Late news from the map that was just replaced changes nothing.
      return event.map === mode.map ? { ...mode, ready: true } : mode;
    case 'failed':
      return mode.map === '3d' ? { map: 'simple', ready: false, failed: true } : mode;
    case 'timeout':
      return mode.map === '3d' && !mode.ready
        ? { map: 'simple', ready: false, failed: true }
        : mode;
    case 'switch':
      return { map: mode.map === '3d' ? 'simple' : '3d', ready: false, failed: false };
  }
}

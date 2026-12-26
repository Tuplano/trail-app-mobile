import type { LocationAccess } from '@/tracking/location-permission';

/** Where the 3D view's web page is at. */
export type Live3DMode = {
  phase: 'loading' | 'ready' | 'failed';
  /** Which page this is: each new number is a new one, built from scratch. */
  page: number;
  /**
   * The app is in the background, so there is no page. It uses much memory,
   * and an iPhone closes apps that do so in the background: that would stop
   * the recording.
   */
  hidden: boolean;
  /** "Try again" was tapped: load it even if the phone seems to have no internet. */
  insist: boolean;
};

export const FIRST_PAGE: Live3DMode = { phase: 'loading', page: 1, hidden: false, insist: false };

export type Live3DEvent =
  | { type: 'ready' }
  /** The page reported an error, crashed, or this phone can't draw 3D. */
  | { type: 'failed' }
  /** LOAD_TIMEOUT_MS have passed since the page was opened. */
  | { type: 'timeout' }
  | { type: 'retry' }
  /** The app went to the background, or came back. */
  | { type: 'background' }
  | { type: 'foreground' };

export function next3DMode(mode: Live3DMode, event: Live3DEvent): Live3DMode {
  switch (event.type) {
    // Late news from a page that is gone changes nothing.
    case 'ready':
      return mode.hidden || mode.phase === 'failed'
        ? mode
        : { ...mode, phase: 'ready', insist: false };
    case 'failed':
      return mode.hidden ? mode : { ...mode, phase: 'failed' };
    case 'timeout':
      return mode.hidden || mode.phase === 'ready' ? mode : { ...mode, phase: 'failed' };
    case 'retry':
      return { ...mode, phase: 'loading', page: mode.page + 1, insist: true };
    case 'background':
      if (mode.hidden) return mode;
      return {
        ...mode,
        phase: mode.phase === 'failed' ? 'failed' : 'loading',
        page: mode.page + 1,
        hidden: true,
      };
    case 'foreground':
      return mode.hidden ? { ...mode, hidden: false } : mode;
  }
}

export type Live3DScreen =
  | 'map'
  | 'loading'
  /** Waiting for the first position: a map of some other place would mislead. */
  | 'locating'
  | 'no-access'
  | 'offline'
  | 'failed';

/** With these the phone never tells where it is, so waiting is no use. */
const NO_POSITION: readonly LocationAccess[] = [
  'services-off',
  'ask-foreground',
  'foreground-blocked',
];

/** What the 3D view shows. */
export function live3DScreen({
  mode,
  online,
  access,
  spotKnown,
}: {
  mode: Live3DMode;
  /** Null until first checked. */
  online: boolean | null;
  access: LocationAccess | null;
  spotKnown: boolean;
}): Live3DScreen {
  if (mode.phase === 'failed') return 'failed';
  // Once it shows, it stays: what is loaded needs no signal.
  if (mode.phase === 'ready') return 'map';
  if (online === false && !mode.insist) return 'offline';
  if (spotKnown) return 'loading';
  return access && NO_POSITION.includes(access) ? 'no-access' : 'locating';
}

/** Why there is no map, or null while there is one or it's on its way. */
export function live3DProblem(
  screen: Live3DScreen,
  recording: boolean,
): { title: string; body: string; canRetry: boolean } | null {
  const carriesOn = recording ? ' Your recording carries on.' : '';
  switch (screen) {
    case 'offline':
      return { title: 'No signal', body: `3D needs internet.${carriesOn}`, canRetry: true };
    case 'failed':
      return {
        title: "The 3D view didn't load",
        body: `3D needs internet.${carriesOn}`,
        canRetry: true,
      };
    case 'no-access':
      return {
        title: "Can't see where you are",
        body: `Allow location on the Record screen first.${carriesOn}`,
        canRetry: false,
      };
    default:
      return null;
  }
}

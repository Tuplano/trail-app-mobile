import type { RecorderStatus } from '@/tracking/recorder-store';

/** Shown when the hike was picked back up after the app closed. */
const RESTORED_NOTE = {
  recording: 'The app closed during your hike, so recording picked up where it left off.',
  paused: 'The app closed during your hike. Resume when you set off again, or finish it.',
} as const;

/** Swiping the app away stops GPS on iPhone; locking the screen doesn't. */
const KEEP_OPEN_NOTE =
  "You can lock your phone, but don't swipe Bakas away: that stops the recording.";

/** Before Start, until the GPS has settled. Only advice: Start always works. */
const WAITING_FOR_GPS_NOTE =
  'Waiting for good GPS. You can start now, but the first part may be less accurate.';

/**
 * The one muted line above the Record buttons, or null. Only ever one, so the
 * buttons stay on small screens; that the hike was restored matters more.
 */
export function recordNote(state: {
  os: string;
  status: RecorderStatus;
  restored: boolean;
  /** Location may be used, but the GPS isn't accurate yet (see isGoodGps). */
  waitingForGps?: boolean;
}): string | null {
  const { os, status, restored, waitingForGps = false } = state;
  if (status === 'idle') return waitingForGps ? WAITING_FOR_GPS_NOTE : null;
  if (status !== 'recording' && status !== 'paused') return null;
  if (restored) return RESTORED_NOTE[status];
  return os === 'ios' && status === 'recording' ? KEEP_OPEN_NOTE : null;
}

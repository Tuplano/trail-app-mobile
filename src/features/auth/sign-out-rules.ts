import type { RecorderStatus } from '@/tracking/recorder-store';

/**
 * Why Sign out isn't possible right now, or null when it is. A hike in
 * progress belongs to the signed-in account and GPS keeps saving to it, so
 * it has to end first. One that is finished but not saved yet would lose its
 * chance to be named or discarded. Deleting the account waits for the same.
 */
export function signOutBlocker(recorder: RecorderStatus): string | null {
  if (recorder === 'recording' || recorder === 'paused') {
    return 'You have a hike in progress. Finish or discard it on Record first.';
  }
  if (recorder === 'finished') {
    return "You have a hike you haven't saved yet. Save or discard it on Record first.";
  }
  return null;
}

import { getDb } from '@/db/database';
import { cleanTitle, editHike } from '@/db/hike-edits';
import type { HikeVisibility } from '@/db/hikes';
import { requireSignedInUserId, signedInUserId } from '@/features/auth/auth-store';
import { showHikeEditInPostLists } from '@/features/feed/feed-api';
import { useSyncStatusStore } from '@/sync/sync-status-store';
import { requestSync } from '@/sync/sync';
import { useRecorderStore } from '@/tracking/recorder-store';

/**
 * Changes a finished hike's name and who can see it: on this phone at once,
 * and on the server now or when the phone is back online. Throws, with the
 * hike as it was, if it couldn't be saved.
 */
export async function editHikeFromHistory(
  hikeId: string,
  edit: { title: string; visibility: HikeVisibility },
): Promise<void> {
  const userId = requireSignedInUserId();
  const saved = { title: cleanTitle(edit.title), visibility: edit.visibility };
  const result = await editHike(await getDb(), userId, hikeId, saved);
  if (result === 'missing') throw new Error(`No finished hike ${hikeId} to edit`);
  if (result === 'unchanged') return;

  // Signed out meanwhile: the edit is saved and goes up when they are back,
  // but what's in memory is the next account's.
  if (signedInUserId() !== userId) return;
  showHikeEditInPostLists(hikeId, saved);
  useSyncStatusStore.getState().noteLocalChange();
  // A finished hike that wasn't saved yet is in History too, while Record
  // still asks for its name. It has one now, and Record's would replace it.
  const recorder = useRecorderStore.getState();
  if (recorder.hikeId === hikeId) await recorder.save(saved.title ?? '');
  void requestSync();
}

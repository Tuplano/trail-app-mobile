import { getDb } from '@/db/database';
import { requireSignedInUserId } from '@/features/auth/auth-store';
import { dropHikeFromPostLists } from '@/features/feed/feed-api';
import { removeHike } from '@/sync/remove-hike';
import { requestSync } from '@/sync/sync';
import { useRecorderStore } from '@/tracking/recorder-store';

/**
 * Deletes a hike from the hike screen: from this phone at once, and from the
 * server now or when the phone is back online. Throws, with the hike still
 * there, if it couldn't be deleted.
 *
 * A finished hike that wasn't saved yet is in History too, while Record still
 * asks for its name. It then goes through the recorder, so Record lets go of
 * it. The recorder refuses while it is recording or paused.
 */
export async function deleteHikeFromHistory(hikeId: string): Promise<void> {
  const userId = requireSignedInUserId();
  const recorder = useRecorderStore.getState();
  if (recorder.hikeId === hikeId) {
    await recorder.discard();
  } else {
    if (!(await removeHike(await getDb(), userId, hikeId))) {
      throw new Error(`No finished hike ${hikeId} to delete`);
    }
    void requestSync();
  }
  // Its post would otherwise stay in the feed until the next reload.
  dropHikeFromPostLists(hikeId);
}

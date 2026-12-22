import { api } from '@/api/client';
import { toApiError } from '@/api/errors';
import { forgetHikeDeletion, getDeletionOwner } from '@/db/hike-deletions';
import type { OutboxItem } from '@/db/outbox';
import type { Db } from '@/db/types';

import { onlyAs } from './account-guard';

/**
 * Tells the server to delete a hike that was deleted on this phone, with its
 * post. Deleting twice is fine there. HIKE_NOT_FOUND is fine too: the hike
 * never got that far. (Only that code: a 404 from something between the phone
 * and the server says nothing about the hike.)
 *
 * Unlike an upload it never gives up: any other error is thrown as one to
 * retry, at most hourly. Someone asked for this hike to be gone, and dropping
 * it would leave it online without a word.
 */
export async function uploadHikeDelete(db: Db, item: OutboxItem): Promise<void> {
  const hikeId = item.entityId;
  const userId = await getDeletionOwner(db, hikeId);
  if (!userId) return; // the account's data was wiped meanwhile
  const { error, response } = await api.DELETE('/api/v1/hikes/{id}', {
    params: { path: { id: hikeId } },
    middleware: [onlyAs(userId)],
  });
  if (!response.ok) {
    const problem = toApiError(error, response);
    if (problem.code !== 'HIKE_NOT_FOUND') throw problem;
  }
  await forgetHikeDeletion(db, hikeId);
}

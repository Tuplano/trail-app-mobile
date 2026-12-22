import { api } from '@/api/client';
import { toApiError } from '@/api/errors';
import type { OutboxItem } from '@/db/outbox';
import { forgetPostDeletion, getPostDeletionOwner } from '@/db/post-deletions';
import type { Db } from '@/db/types';

import { onlyAs } from './account-guard';

/**
 * Tells the server to delete a post that was deleted on this phone; its hike
 * stays there. Deleting twice is fine there. POST_NOT_FOUND is fine too: the
 * post never got that far. (Only that code: a 404 from something between the
 * phone and the server says nothing about the post.)
 *
 * Like a hike's deletion it never gives up: any other error is thrown as one
 * to retry, at most hourly.
 */
export async function uploadPostDelete(db: Db, item: OutboxItem): Promise<void> {
  const postId = item.entityId;
  const userId = await getPostDeletionOwner(db, postId);
  if (!userId) return; // the account's data was wiped meanwhile
  const { error, response } = await api.DELETE('/api/v1/posts/{id}', {
    params: { path: { id: postId } },
    middleware: [onlyAs(userId)],
  });
  if (!response.ok) {
    const problem = toApiError(error, response);
    if (problem.code !== 'POST_NOT_FOUND') throw problem;
  }
  await forgetPostDeletion(db, postId);
}

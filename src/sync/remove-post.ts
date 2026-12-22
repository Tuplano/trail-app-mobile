import { deletePostEverywhere, type PostToDelete } from '@/db/post-deletions';
import type { Db } from '@/db/types';

import { deletePhotoFile } from './photo-files';

/**
 * Deletes a hike's post from this phone, with its photo files, and queues its
 * deletion on the server. The hike stays, as "Only me". Works offline; call requestSync()
 * afterwards to tell the server now if there is signal. False when there was
 * no such post of this account to delete.
 */
export async function removePost(db: Db, userId: string, post: PostToDelete): Promise<boolean> {
  const files = await deletePostEverywhere(db, userId, post);
  if (!files) return false;
  // The post is gone by now, so a file that can't be deleted is only logged.
  for (const uri of files) deletePhotoFile(uri);
  return true;
}

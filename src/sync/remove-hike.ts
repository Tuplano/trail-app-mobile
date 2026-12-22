import { deleteHikeEverywhere } from '@/db/hike-deletions';
import type { Db } from '@/db/types';

import { deletePhotoFile } from './photo-files';
import { deleteImportFile } from './upload-import';

/**
 * Deletes a finished hike from this phone, with its files, and queues its
 * deletion on the server. Works offline; call requestSync() afterwards to
 * tell the server now if there is signal. False when there was no such hike
 * of this account to delete.
 */
export async function removeHike(db: Db, userId: string, hikeId: string): Promise<boolean> {
  const files = await deleteHikeEverywhere(db, userId, hikeId);
  if (!files) return false;
  // The hike is gone by now, so a file that can't be deleted is only logged.
  for (const uri of files.photos) deletePhotoFile(uri);
  if (files.importFile) deleteImportFile(files.importFile);
  return true;
}

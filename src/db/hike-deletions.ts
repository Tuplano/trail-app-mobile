import { enqueue } from './outbox';
import type { Db } from './types';

/** The app's own files that belonged to a deleted hike, for the caller to delete. */
export type HikeFiles = {
  /** Copies of its post's photos (some may be gone already, once uploaded). */
  photos: string[];
  /** The GPX file it was imported from, until the server has it. */
  importFile: string | null;
};

/**
 * Deletes one of the account's finished hikes from the phone and queues its
 * deletion on the server, in one transaction: all or nothing. Its points,
 * post and photo rows go too, and so does anything of it waiting to upload.
 *
 * It's queued for every hike, also one that looks never uploaded: a try whose
 * answer got lost may have reached the server, and only the server knows.
 *
 * Returns its files (files can't be part of a transaction), or null, with
 * nothing changed, when it isn't this account's, or is still being recorded.
 */
export async function deleteHikeEverywhere(
  db: Db,
  userId: string,
  hikeId: string,
  now: number = Date.now(),
): Promise<HikeFiles | null> {
  let files: HikeFiles | null = null;
  await db.withTransactionAsync(async (tx) => {
    const hike = await tx.getFirstAsync<{ import_file_uri: string | null }>(
      "SELECT import_file_uri FROM hikes WHERE id = ? AND user_id = ? AND status = 'finished'",
      [hikeId, userId],
    );
    if (!hike) return;
    const photos = await tx.getAllAsync<{ uri: string }>(
      `SELECT ph.file_uri AS uri FROM post_photos ph JOIN posts p ON p.id = ph.post_id
       WHERE p.hike_id = ? ORDER BY ph.position`,
      [hikeId],
    );
    // The queue first: finding the post's item needs the post row.
    await tx.runAsync(
      `DELETE FROM outbox
       WHERE (kind IN ('hike', 'hike_edit') AND entity_id = ?)
          OR (kind = 'post' AND entity_id IN (SELECT id FROM posts WHERE hike_id = ?))`,
      [hikeId, hikeId],
    );
    // Points, the post and its photo rows go with the hike (ON DELETE CASCADE).
    await tx.runAsync('DELETE FROM hikes WHERE id = ?', [hikeId]);
    await tx.runAsync(
      'INSERT INTO hike_deletions (hike_id, user_id, deleted_at) VALUES (?, ?, ?)',
      [hikeId, userId, now],
    );
    await enqueue(tx, 'hike_delete', hikeId, now);
    files = { photos: photos.map((photo) => photo.uri), importFile: hike.import_file_uri };
  });
  return files;
}

/** Whose deleted hike this is, or null when no deletion of it is waiting. */
export async function getDeletionOwner(db: Db, hikeId: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ user_id: string }>(
    'SELECT user_id FROM hike_deletions WHERE hike_id = ?',
    [hikeId],
  );
  return row?.user_id ?? null;
}

/**
 * The server has deleted the hike: forgets the deletion and its queue item.
 * Together, because the item's owner is only known from the deletion: an
 * item left alone would belong to nobody and never leave the queue.
 */
export async function forgetHikeDeletion(db: Db, hikeId: string): Promise<void> {
  await db.withTransactionAsync(async (tx) => {
    await tx.runAsync("DELETE FROM outbox WHERE kind = 'hike_delete' AND entity_id = ?", [hikeId]);
    await tx.runAsync('DELETE FROM hike_deletions WHERE hike_id = ?', [hikeId]);
  });
}

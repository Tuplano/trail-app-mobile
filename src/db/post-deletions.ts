import { type HikeEdit, saveHikeEdit } from './hike-edits';
import type { HikeVisibility } from './hikes';
import { enqueue } from './outbox';
import type { Db } from './types';

/**
 * Which post to delete: a hike has at most one. `postId` is for a post from
 * the server's feed, which the phone may know nothing about.
 * `shownVisibility` is who could see the hike where the post was shown: it may
 * have been shared on another phone, while this phone still has it as private.
 */
export type PostToDelete = {
  hikeId: string;
  postId?: string;
  shownVisibility?: HikeVisibility;
};

/**
 * Deletes a hike's post from the phone and queues its deletion on the
 * server, in one transaction: all or nothing. The hike stays and is no longer
 * shared. Its photo rows go too, and so does the post's waiting upload.
 *
 * The hike becomes private ("Only me"), queued like any edit: without its
 * post, a public hike could still be opened by anyone who has its id. Only if
 * the hike is on this phone; an edit sends its title along, unknown otherwise.
 *
 * It's queued for every post, also one that looks never uploaded: a try
 * whose answer got lost may have reached the server, and only the server knows.
 *
 * Works for a post made on this phone, one made elsewhere (server_post_id),
 * and one whose hike isn't on this phone. If the phone and the server know
 * the hike's post by different ids (shared again elsewhere), all of them go:
 * the hike must not still look shared, or be shared.
 *
 * Returns the app's own photo files for the caller to delete (files can't be
 * part of a transaction), or null, with nothing changed, when there is no
 * such post or the hike is another account's.
 */
export async function deletePostEverywhere(
  db: Db,
  userId: string,
  { hikeId, postId, shownVisibility }: PostToDelete,
  now: number = Date.now(),
): Promise<string[] | null> {
  let files: string[] | null = null;
  await db.withTransactionAsync(async (tx) => {
    const hike = await tx.getFirstAsync<
      HikeEdit & { user_id: string | null; server_post_id: string | null }
    >('SELECT user_id, server_post_id, title, visibility FROM hikes WHERE id = ?', [hikeId]);
    if (hike?.user_id && hike.user_id !== userId) return;
    const onPhone = await tx.getFirstAsync<{ id: string }>(
      'SELECT id FROM posts WHERE hike_id = ?',
      [hikeId],
    );
    const ids = new Set([postId, onPhone?.id, hike?.server_post_id].filter((id) => id != null));
    if (ids.size === 0) return;

    const photos = await tx.getAllAsync<{ uri: string }>(
      `SELECT ph.file_uri AS uri FROM post_photos ph JOIN posts p ON p.id = ph.post_id
       WHERE p.hike_id = ? ORDER BY ph.position`,
      [hikeId],
    );
    await tx.runAsync(
      `DELETE FROM outbox
       WHERE kind = 'post' AND entity_id IN (SELECT id FROM posts WHERE hike_id = ?)`,
      [hikeId],
    );
    // Its photo rows go with it (ON DELETE CASCADE).
    await tx.runAsync('DELETE FROM posts WHERE hike_id = ?', [hikeId]);
    await tx.runAsync('UPDATE hikes SET server_post_id = NULL WHERE id = ?', [hikeId]);
    // Queued before the deletion: "Only me" hides the post from others too.
    if (hike && [hike.visibility, shownVisibility ?? 'private'].some((v) => v !== 'private')) {
      await saveHikeEdit(tx, hikeId, { title: hike.title, visibility: 'private' }, now);
    }
    for (const id of ids) {
      // OR IGNORE: a feed loaded before the server heard of the deletion
      // still shows the post, so it can be deleted twice.
      await tx.runAsync(
        `INSERT OR IGNORE INTO post_deletions (post_id, hike_id, user_id, deleted_at)
         VALUES (?, ?, ?, ?)`,
        [id, hikeId, userId, now],
      );
      await enqueue(tx, 'post_delete', id, now);
    }
    files = photos.map((photo) => photo.uri);
  });
  return files;
}

/** Whose deleted post this is, or null when no deletion of it is waiting. */
export async function getPostDeletionOwner(db: Db, postId: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ user_id: string }>(
    'SELECT user_id FROM post_deletions WHERE post_id = ?',
    [postId],
  );
  return row?.user_id ?? null;
}

/** Whether an earlier post of this hike still has to be deleted on the server. */
export async function hasWaitingPostDeletion(db: Db, hikeId: string): Promise<boolean> {
  const row = await db.getFirstAsync('SELECT 1 FROM post_deletions WHERE hike_id = ? LIMIT 1', [
    hikeId,
  ]);
  return row !== null;
}

/**
 * The server has deleted the post: forgets the deletion and its queue item.
 * Together, because the item's owner is only known from the deletion: an
 * item left alone would belong to nobody and never leave the queue.
 */
export async function forgetPostDeletion(db: Db, postId: string): Promise<void> {
  await db.withTransactionAsync(async (tx) => {
    await tx.runAsync("DELETE FROM outbox WHERE kind = 'post_delete' AND entity_id = ?", [postId]);
    await tx.runAsync('DELETE FROM post_deletions WHERE post_id = ?', [postId]);
  });
}

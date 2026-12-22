import type { Hike, HikeVisibility } from './hikes';
import { enqueue } from './outbox';
import type { Db, Tx } from './types';

/** The API's limit on a hike's title; a longer one is refused for good. */
export const MAX_TITLE_LENGTH = 100;

/** What was typed as a hike's name, as it is saved: trimmed, and null for no name. */
export function cleanTitle(text: string): string | null {
  return text.trim().slice(0, MAX_TITLE_LENGTH).trim() || null;
}

/** What can be changed about a finished hike. */
export type HikeEdit = Pick<Hike, 'title' | 'visibility'>;

/**
 * Saves an edit of a hike and queues it for the server, inside the caller's
 * transaction.
 *
 * client_updated_at always moves forward, also when the phone's clock is
 * behind: the server keeps the version with the newest time, so an edit that
 * looked older would be ignored.
 */
export async function saveHikeEdit(
  tx: Tx,
  hikeId: string,
  edit: HikeEdit,
  now: number,
): Promise<void> {
  await tx.runAsync(
    `UPDATE hikes SET title = ?, visibility = ?, client_updated_at = MAX(?, client_updated_at + 1)
     WHERE id = ?`,
    [edit.title, edit.visibility, now, hikeId],
  );
  await enqueue(tx, 'hike_edit', hikeId, now);
}

/**
 * Changes the name of one of the account's finished hikes and who can see
 * it, and queues the change for the server, all or nothing.
 *
 * 'unchanged' saves nothing, so opening the sheet and tapping Save can't
 * overwrite a change made elsewhere. 'missing': not this account's hike, or
 * still being recorded.
 */
export async function editHike(
  db: Db,
  userId: string,
  hikeId: string,
  edit: HikeEdit,
  now: number = Date.now(),
): Promise<'saved' | 'unchanged' | 'missing'> {
  let result: 'saved' | 'unchanged' | 'missing' = 'missing';
  await db.withTransactionAsync(async (tx) => {
    const hike = await tx.getFirstAsync<HikeEdit>(
      "SELECT title, visibility FROM hikes WHERE id = ? AND user_id = ? AND status = 'finished'",
      [hikeId, userId],
    );
    if (!hike) return;
    if (hike.title === edit.title && hike.visibility === edit.visibility) {
      result = 'unchanged';
      return;
    }
    await saveHikeEdit(tx, hikeId, edit, now);
    result = 'saved';
  });
  return result;
}

/** The hike as the server has it after an edit was sent. */
export type ServerVersion = {
  title: string | null;
  visibility: HikeVisibility;
  clientUpdatedAt: number;
};

/**
 * The server answered an edit: saves the version it has now (its own, if
 * the hike was edited later on another phone) and takes the edit out of the
 * queue. Only if the hike is still the version that was sent (`sentAt`):
 * false means it was edited again meanwhile, and that edit must be sent too.
 *
 * One transaction, because queuing an edit that is already queued does
 * nothing: a new edit landing between the check and the removal would be lost.
 */
export async function settleHikeEdit(
  db: Db,
  hikeId: string,
  sentAt: number,
  server: ServerVersion,
): Promise<boolean> {
  let settled = false;
  await db.withTransactionAsync(async (tx) => {
    const { changes } = await tx.runAsync(
      `UPDATE hikes SET title = ?, visibility = ?, client_updated_at = ?
       WHERE id = ? AND client_updated_at = ?`,
      [server.title, server.visibility, server.clientUpdatedAt, hikeId, sentAt],
    );
    if (changes === 0) return;
    await tx.runAsync("DELETE FROM outbox WHERE kind = 'hike_edit' AND entity_id = ?", [hikeId]);
    settled = true;
  });
  return settled;
}

/** Makes the phone's version newer than the server's, so the server takes it. */
export async function moveEditPast(db: Db, hikeId: string, serverTime: number): Promise<void> {
  await db.runAsync(
    'UPDATE hikes SET client_updated_at = MAX(client_updated_at, ?) WHERE id = ?',
    [serverTime + 1, hikeId],
  );
}

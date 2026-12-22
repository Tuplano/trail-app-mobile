import { getDueItems, markDone, markFailed, type OutboxItem, type OutboxKind } from '@/db/outbox';
import type { Db } from '@/db/types';
import { signedInUserId } from '@/features/auth/auth-store';

import { isAccountChange } from './account-guard';
import { GiveUpError, NotYetError, retryDelayMs } from './retry';

/**
 * Uploads one outbox item. Throws if the upload failed: a GiveUpError when
 * retrying can't help (the item is dropped), a NotYetError when it must wait
 * (it stays as it is), anything else to retry later.
 */
export type UploadHandler = (db: Db, item: OutboxItem) => Promise<void>;

/** Which handler uploads each kind. A kind without one stays queued for now. */
export type UploadHandlers = Partial<Record<OutboxKind, UploadHandler>>;

const BATCH = 20;

/**
 * What a run did. `deleted`: hikes deleted on the server. `changed`: posts
 * deleted and hikes edited there. `skipped`: left in the queue as it was (no
 * handler yet, or not yet).
 */
export type OutboxRun = {
  uploaded: number;
  deleted: number;
  changed: number;
  failed: number;
  gaveUp: number;
  skipped: number;
};

/**
 * Works once through the account's outbox items that are due: each one goes to the
 * handler for its kind. Success removes it; a failure schedules a retry,
 * waiting longer after each failure (see retryDelayMs); giving up removes it.
 * One failure doesn't stop the rest (a bad item mustn't block good ones).
 * An item that must wait is looked at again once another item has left the
 * queue, because that may be what it waited for: a hike's edit waits for its
 * upload, and a new post for the deletion of the hike's old one.
 *
 * Stops as soon as the account is no longer signed in. What's left stays
 * queued exactly as it was, for when that account signs in again.
 */
export async function processOutbox(
  db: Db,
  userId: string,
  handlers: UploadHandlers,
  now: () => number = Date.now,
): Promise<OutboxRun> {
  const run: OutboxRun = { uploaded: 0, deleted: 0, changed: 0, failed: 0, gaveUp: 0, skipped: 0 };
  const seen = new Set<number>();
  const mustWait = new Set<number>();
  /** An item left the queue: gives the ones that had to wait another turn. */
  const lookAgain = () => {
    for (const id of mustWait) seen.delete(id);
    run.skipped -= mustWait.size;
    mustWait.clear();
  };

  // Items without a handler stay due, so page past them instead of re-reading them.
  for (;;) {
    const items = (await getDueItems(db, userId, now(), BATCH + seen.size)).filter((i) => !seen.has(i.id));
    if (items.length === 0) return run;

    for (const item of items) {
      if (signedInUserId() !== userId) return run;
      seen.add(item.id);
      const upload = handlers[item.kind];
      if (!upload) {
        run.skipped++;
        continue;
      }
      try {
        await upload(db, item);
        await markDone(db, item.id);
        if (item.kind === 'hike_delete') run.deleted++;
        else if (item.kind === 'post_delete' || item.kind === 'hike_edit') run.changed++;
        else run.uploaded++;
        lookAgain();
      } catch (error) {
        if (error instanceof NotYetError) {
          run.skipped++;
          mustWait.add(item.id);
          continue;
        }
        if (error instanceof GiveUpError) {
          console.warn(`Gave up uploading ${item.kind} ${item.entityId}`, error.reason);
          await markDone(db, item.id);
          run.gaveUp++;
          lookAgain();
        } else if (isAccountChange(error, userId)) {
          return run; // not a failed try: no attempt counted, no wait
        } else {
          const retryAt = now() + retryDelayMs(item.attempts);
          await markFailed(db, item.id, describe(error), retryAt);
          run.failed++;
        }
      }
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

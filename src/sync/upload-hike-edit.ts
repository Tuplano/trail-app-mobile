import { api } from '@/api/client';
import { toApiError } from '@/api/errors';
import type { components } from '@/api/schema';
import { moveEditPast, settleHikeEdit } from '@/db/hike-edits';
import { getHike } from '@/db/hikes';
import type { OutboxItem } from '@/db/outbox';
import { countTrackPoints } from '@/db/track-points';
import type { Db } from '@/db/types';

import { onlyAs } from './account-guard';
import { NotYetError } from './retry';
import { toUpsertBody } from './upload-hike';

type ServerHike = components['schemas']['HikeDto'];

/** Sends per run before the rest waits for a retry, so an odd answer can't loop forever. */
const MAX_SENDS = 5;

/** An import's own time is set this close to when the server created the hike. */
const IMPORT_STAMP_MS = 60_000;

/**
 * Whether the server's time for this hike only says when its GPX file
 * arrived. The server uses its own clock for that, so it can be later than a
 * real edit on a phone whose clock is behind, or one made during the upload.
 */
function isImportTime(server: ServerHike): boolean {
  return (
    server.source === 'imported' &&
    Math.abs(Date.parse(server.clientUpdatedAt) - Date.parse(server.createdAt)) < IMPORT_STAMP_MS
  );
}

/**
 * Sends a hike's new name and who can see it: PUT /hikes/{id}. The server
 * keeps whichever version is newest and answers with it, so if the hike was
 * edited later on another phone, that version is saved here instead.
 *
 * Waits until the hike itself is uploaded: that upload may already have sent
 * the old name. A hike the server refused ('failed') needs no edit sent:
 * Retry uploads it as it is by then. If the hike is edited again while this
 * is on its way, that version is sent too.
 *
 * HIKE_NOT_FOUND means the hike is gone there, so there is nothing to hide.
 * Any other refusal is retried, at most hourly, and never given up on: the
 * edit may be "Only me", and dropping it would leave the hike visible
 * without a word.
 */
export async function uploadHikeEdit(db: Db, item: OutboxItem): Promise<void> {
  for (let sends = 0; sends < MAX_SENDS; sends++) {
    const hike = await getHike(db, item.entityId);
    if (!hike || hike.syncStatus === 'failed') return;
    if (hike.syncStatus !== 'synced') {
      // Without a single point it never uploads, so don't wait for it.
      if ((await countTrackPoints(db, hike.id)) === 0) return;
      throw new NotYetError('Waiting for the hike to upload first');
    }

    const { data, error, response } = await api.PUT('/api/v1/hikes/{id}', {
      params: { path: { id: hike.id } },
      body: toUpsertBody(hike),
      middleware: [onlyAs(hike.userId)],
    });
    if (!data) {
      const problem = toApiError(error, response);
      if (problem.code === 'HIKE_NOT_FOUND') return;
      throw problem;
    }

    const server = {
      title: data.title,
      visibility: data.visibility,
      clientUpdatedAt: Date.parse(data.clientUpdatedAt),
    };
    const taken = server.title === hike.title && server.visibility === hike.visibility;
    if (!taken && isImportTime(data)) {
      await moveEditPast(db, hike.id, server.clientUpdatedAt);
      continue;
    }
    if (await settleHikeEdit(db, hike.id, hike.clientUpdatedAt, server)) return;
  }
  throw new Error('The hike kept changing while its edit was sent');
}

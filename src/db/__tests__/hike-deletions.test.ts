import { countNotUploaded } from '../account-data';
import { deleteHikeEverywhere, forgetHikeDeletion, getDeletionOwner } from '../hike-deletions';
import {
  countFailedHikes,
  createHike,
  createImportedHike,
  listFinishedHikes,
  listHikeIds,
  setHikeStatus,
} from '../hikes';
import { prepareDatabase } from '../migrations';
import {
  countWaiting,
  enqueue,
  enqueueUnsyncedHikes,
  getDueItems,
  getNextAttemptAt,
  makeAllDue,
  markFailed,
} from '../outbox';
import { createPost } from '../posts';
import { addTrackPoints } from '../track-points';
import type { Db } from '../types';
import { createTestDb } from './test-db';

const USER = 'user-1';
const OTHER = 'user-2';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) =>
    new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));

async function freshDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  return db;
}

/** A finished hike, shared with two photos, both it and its post queued. */
async function sharedHike(db: Db, userId: string, startedAt: number) {
  const { id } = await createHike(db, userId, startedAt);
  await addTrackPoints(db, id, [{ recordedAt: startedAt, lat: 14.6, lng: 121 }]);
  await setHikeStatus(db, id, 'finished', startedAt + 1000);
  await enqueue(db, 'hike', id, 0);
  const photos = [0, 1].map((n) => ({
    id: `${id}-${n}`,
    fileUri: `file:///${id}-${n}.jpg`,
    contentType: 'image/jpeg' as const,
    sizeBytes: 10,
  }));
  const post = { hikeId: id, caption: null, visibility: 'public' as const, photos };
  await createPost(db, post, startedAt);
  return { id, files: photos.map((photo) => photo.fileUri) };
}

const TABLES = ['hikes', 'track_points', 'posts', 'post_photos', 'outbox', 'hike_deletions'];
const everything = (db: Db) =>
  Promise.all(TABLES.map((table) => db.getAllAsync(`SELECT * FROM ${table}`)));

describe('deleteHikeEverywhere', () => {
  it('removes the hike with all that is its own, and queues the deletion', async () => {
    const db = await freshDb();
    const kept = await sharedHike(db, USER, 1000);
    const before = await everything(db);
    const gone = await sharedHike(db, USER, 100_000);

    const files = await deleteHikeEverywhere(db, USER, gone.id, 5000);

    expect(files).toEqual({ photos: gone.files, importFile: null });
    const after = await everything(db);
    expect(after.slice(0, 4)).toEqual(before.slice(0, 4)); // the other hike is untouched
    expect(after[4]).toEqual([
      ...before[4],
      expect.objectContaining({ kind: 'hike_delete', entity_id: gone.id, next_attempt_at: 5000 }),
    ]);
    expect(after[5]).toEqual([{ hike_id: gone.id, user_id: USER, deleted_at: 5000 }]);
    expect((await listFinishedHikes(db, USER)).map((h) => h.id)).toEqual([kept.id]);
  });

  it("hands back an imported hike's file", async () => {
    const db = await freshDb();
    await createImportedHike(db, {
      id: 'imported',
      userId: USER,
      title: null,
      startedAt: 1,
      endedAt: 2,
      fileUri: 'file:///i.gpx',
      stats: { distanceM: 0, elevationGainM: 0, movingTimeS: 0 },
      points: [{ recordedAt: 1, lat: 14, lng: 121 }],
    });
    expect(await deleteHikeEverywhere(db, USER, 'imported')).toEqual({
      photos: [],
      importFile: 'file:///i.gpx',
    });
  });

  it('changes nothing when a step fails', async () => {
    const db = await freshDb();
    const { id } = await sharedHike(db, USER, 1000);
    // The last step, queuing the deletion, fails.
    await db.execAsync(`CREATE TRIGGER fail BEFORE INSERT ON outbox
      BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
    const before = await everything(db);

    await expect(deleteHikeEverywhere(db, USER, id)).rejects.toThrow('disk full');

    expect(await everything(db)).toEqual(before);
  });

  it("refuses another account's hike and one still being recorded", async () => {
    const db = await freshDb();
    const { id } = await sharedHike(db, USER, 1000);
    const recording = await createHike(db, USER, 200_000);
    const paused = await createHike(db, USER, 300_000);
    await setHikeStatus(db, paused.id, 'paused');
    const before = await everything(db);

    expect(await deleteHikeEverywhere(db, OTHER, id)).toBeNull();
    expect(await deleteHikeEverywhere(db, USER, recording.id)).toBeNull();
    expect(await deleteHikeEverywhere(db, USER, paused.id)).toBeNull();

    expect(await everything(db)).toEqual(before);
  });
});

describe('a waiting deletion', () => {
  it("isn't counted as a hike or post to upload, or as failed, but is retried", async () => {
    const db = await freshDb();
    const { id } = await sharedHike(db, USER, 1000);
    await deleteHikeEverywhere(db, USER, id, 5000);
    const [item] = await getDueItems(db, USER, 5000);
    await markFailed(db, item.id, 'HTTP 500', 9000);

    const none = { waiting: 0, backingOff: 0 };
    expect(await countWaiting(db, USER, 'hike', 6000)).toEqual(none);
    expect(await countWaiting(db, USER, 'post', 6000)).toEqual(none);
    expect(await countFailedHikes(db, USER)).toBe(0);
    expect(await countNotUploaded(db, USER)).toEqual({ hikes: 0, posts: 0 });
    expect(await enqueueUnsyncedHikes(db, USER)).toBe(0);
    expect(await getNextAttemptAt(db, USER)).toBe(9000);
    await makeAllDue(db, USER, 6000);
    expect(await getDueItems(db, USER, 6000)).toHaveLength(1);
  });

  it('belongs to whoever deleted the hike, until the server confirms', async () => {
    const db = await freshDb();
    const { id } = await sharedHike(db, USER, 1000);
    await deleteHikeEverywhere(db, USER, id, 5000);

    expect(await getDueItems(db, OTHER, 5000)).toEqual([]);
    expect(await getNextAttemptAt(db, OTHER)).toBeNull();
    expect(await getDeletionOwner(db, id)).toBe(USER);
    expect(await listHikeIds(db)).toEqual(new Set([id])); // so it isn't downloaded again

    await forgetHikeDeletion(db, id);
    expect((await everything(db)).flat()).toEqual([]);
  });
});

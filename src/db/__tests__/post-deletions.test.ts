import { countNotUploaded } from '../account-data';
import { createHike, getHike, saveDownloadedHike, setHikeStatus } from '../hikes';
import { prepareDatabase } from '../migrations';
import { countWaiting, getDueItems } from '../outbox';
import {
  deletePostEverywhere,
  forgetPostDeletion,
  getPostDeletionOwner,
  hasWaitingPostDeletion,
} from '../post-deletions';
import { createPost, getPostForHike, listUnsentPosts } from '../posts';
import type { Db } from '../types';
import { createTestDb } from './test-db';

const USER = 'user-1';
const OTHER = 'user-2';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) =>
    new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));

let db: Db;
beforeEach(async () => {
  db = createTestDb();
  await prepareDatabase(db);
});

async function sharedHike(startedAt: number, userId = USER) {
  const { id: hikeId } = await createHike(db, userId, startedAt);
  await setHikeStatus(db, hikeId, 'finished', startedAt + 1000);
  const photo = {
    id: `photo-${startedAt}`,
    fileUri: `file:///${startedAt}.jpg`,
    contentType: 'image/jpeg' as const,
    sizeBytes: 10,
  };
  const postId = await createPost(
    db,
    { hikeId, caption: null, visibility: 'public', photos: [photo] },
    startedAt,
  );
  return { hikeId, postId, file: photo.fileUri };
}
const downloaded = (id: string, serverPostId: string | null) =>
  saveDownloadedHike(db, {
    id,
    userId: USER,
    title: null,
    source: 'recorded',
    visibility: 'public',
    startedAt: 1,
    endedAt: 2,
    clientUpdatedAt: 2,
    stats: { distanceM: 0, elevationGainM: 0, movingTimeS: 0 },
    statsSource: 'server',
    serverPostId,
    points: [],
  });
const TABLES = ['hikes', 'posts', 'post_photos', 'outbox', 'post_deletions'];
const everything = () => Promise.all(TABLES.map((t) => db.getAllAsync(`SELECT * FROM ${t}`)));
const deletions = () => db.getAllAsync('SELECT post_id, hike_id, user_id FROM post_deletions');
const queue = async () => (await getDueItems(db, USER, 1e14)).map((i) => [i.kind, i.entityId]);

describe('deletePostEverywhere', () => {
  it('removes the post and its photos, keeps the hike, and queues the deletion', async () => {
    const kept = await sharedHike(1000);
    const gone = await sharedHike(100_000);
    const hike = await getHike(db, gone.hikeId);

    expect(await deletePostEverywhere(db, USER, { hikeId: gone.hikeId }, 5000)).toEqual([gone.file]);

    expect(await getHike(db, gone.hikeId)).toEqual(hike);
    expect((await listUnsentPosts(db, USER)).map((p) => p.id)).toEqual([kept.postId]);
    expect(await db.getAllAsync('SELECT post_id FROM post_photos')).toEqual([
      { post_id: kept.postId },
    ]);
    expect(await deletions()).toEqual([
      { post_id: gone.postId, hike_id: gone.hikeId, user_id: USER },
    ]);
    expect(await queue()).toEqual([
      ['post', kept.postId],
      ['post_delete', gone.postId],
    ]);
    // Not something left to upload, for the strips and the delete-account warning.
    expect((await countWaiting(db, USER, 'post')).waiting).toBe(1);
    expect((await countNotUploaded(db, USER)).posts).toBe(1);
  });

  it('forgets a post that was made elsewhere', async () => {
    await downloaded('h1', 'server-post');
    expect(await deletePostEverywhere(db, USER, { hikeId: 'h1' })).toEqual([]);
    expect((await getHike(db, 'h1'))?.serverPostId).toBeNull();
    expect(await queue()).toEqual([['post_delete', 'server-post']]);
  });

  it("deletes a post whose hike isn't on this phone, also twice", async () => {
    const post = { hikeId: 'elsewhere', postId: 'p9' };
    expect(await deletePostEverywhere(db, USER, post)).toEqual([]);
    expect(await deletePostEverywhere(db, USER, post)).toEqual([]);
    expect(await deletions()).toEqual([{ post_id: 'p9', hike_id: 'elsewhere', user_id: USER }]);
    expect(await queue()).toEqual([['post_delete', 'p9']]);
    // Downloaded while the server still lists the post: it isn't shared.
    await downloaded('elsewhere', 'p9');
    expect((await getHike(db, 'elsewhere'))?.serverPostId).toBeNull();
    await downloaded('another', 'p10');
    expect((await getHike(db, 'another'))?.serverPostId).toBe('p10');
  });

  it('takes both ids when the hike was shared again elsewhere', async () => {
    const { hikeId, postId } = await sharedHike(1000);
    await deletePostEverywhere(db, USER, { hikeId, postId: 'newer' });
    expect(await getPostForHike(db, hikeId)).toBeNull();
    expect((await queue()).map(([, id]) => id).sort()).toEqual([postId, 'newer'].sort());
  });

  it("refuses another account's hike and a hike without a post", async () => {
    const { hikeId, postId } = await sharedHike(1000);
    const bare = await createHike(db, USER, 9000);
    const before = await everything();
    expect(await deletePostEverywhere(db, OTHER, { hikeId, postId })).toBeNull();
    expect(await deletePostEverywhere(db, USER, { hikeId: bare.id })).toBeNull();
    expect(await everything()).toEqual(before);
  });

  it('changes nothing when a step fails', async () => {
    const { hikeId } = await sharedHike(1000);
    await db.execAsync(`CREATE TRIGGER fail BEFORE INSERT ON outbox
      BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
    const before = await everything();
    await expect(deletePostEverywhere(db, USER, { hikeId })).rejects.toThrow('disk full');
    expect(await everything()).toEqual(before);
  });
});

it('a waiting deletion belongs to whoever deleted the post, until the server confirms', async () => {
  const { hikeId, postId } = await sharedHike(1000);
  await deletePostEverywhere(db, USER, { hikeId });
  expect(await getDueItems(db, OTHER, 1e14)).toEqual([]);
  expect(await getPostDeletionOwner(db, postId)).toBe(USER);
  expect(await hasWaitingPostDeletion(db, hikeId)).toBe(true);

  await forgetPostDeletion(db, postId);
  expect(await queue()).toEqual([]);
  expect(await getPostDeletionOwner(db, postId)).toBeNull();
  expect(await hasWaitingPostDeletion(db, hikeId)).toBe(false);
});

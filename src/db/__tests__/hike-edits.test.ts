import { countNotUploaded } from '../account-data';
import { cleanTitle, editHike, MAX_TITLE_LENGTH, moveEditPast, settleHikeEdit } from '../hike-edits';
import { deleteHikeEverywhere } from '../hike-deletions';
import { countFailedHikes, createHike, getHike, setHikeStatus, setHikeTitle } from '../hikes';
import { prepareDatabase } from '../migrations';
import { countWaiting, getDueItems } from '../outbox';
import { createPost } from '../posts';
import type { Db } from '../types';
import { createTestDb } from './test-db';

const USER = 'user-1';
const OTHER = 'user-2';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) =>
    new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));

let db: Db;
let id: string;
beforeEach(async () => {
  db = createTestDb();
  await prepareDatabase(db);
  id = (await createHike(db, USER, 1000)).id;
  await setHikeStatus(db, id, 'finished', 2000);
});

const EDIT = { title: 'Ridge', visibility: 'private' } as const;
const queue = async () => (await getDueItems(db, USER, 1e14)).map((i) => [i.kind, i.entityId]);

it('cleans a typed name: trimmed, blank is none, no longer than the API takes', () => {
  expect(cleanTitle('  Ridge walk ')).toBe('Ridge walk');
  expect(cleanTitle('   ')).toBeNull();
  expect(cleanTitle('x'.repeat(150))).toHaveLength(MAX_TITLE_LENGTH);
});

describe('editHike', () => {
  it('saves the name and audience and queues them once', async () => {
    expect(await editHike(db, USER, id, { title: 'A', visibility: 'public' }, 5000)).toBe('saved');
    expect(await editHike(db, USER, id, EDIT, 6000)).toBe('saved');
    expect(await getHike(db, id)).toMatchObject({ ...EDIT, clientUpdatedAt: 6000 });
    expect(await queue()).toEqual([['hike_edit', id]]);
    // It isn't a hike waiting to upload, for the strips and the delete-account warning.
    expect(await countWaiting(db, USER, 'hike')).toEqual({ waiting: 0, backingOff: 0 });
    expect(await countNotUploaded(db, USER)).toEqual({ hikes: 0, posts: 0 });
    expect(await countFailedHikes(db, USER)).toBe(0);
  });

  it('counts as newer even when the clock is behind, and so do sharing and naming', async () => {
    await editHike(db, USER, id, EDIT, 10);
    expect((await getHike(db, id))?.clientUpdatedAt).toBe(2001);
    await createPost(db, { hikeId: id, caption: null, visibility: 'public', photos: [] }, 10);
    expect((await getHike(db, id))?.clientUpdatedAt).toBe(2002);
    await setHikeTitle(db, id, 'x', 10);
    expect((await getHike(db, id))?.clientUpdatedAt).toBe(2003);
  });

  it('saves nothing when nothing changed', async () => {
    const before = await getHike(db, id);
    expect(await editHike(db, USER, id, { title: null, visibility: 'private' })).toBe('unchanged');
    expect(await getHike(db, id)).toEqual(before);
    expect(await queue()).toEqual([]);
  });

  it("refuses another account's hike, an unfinished one and a missing one", async () => {
    const recording = await createHike(db, USER, 5000);
    expect(await editHike(db, OTHER, id, EDIT)).toBe('missing');
    expect(await editHike(db, USER, recording.id, EDIT)).toBe('missing');
    expect(await editHike(db, USER, 'nope', EDIT)).toBe('missing');
    expect((await getHike(db, id))?.title).toBeNull();
    expect(await queue()).toEqual([]);
  });

  it('changes nothing when it cannot be queued', async () => {
    await db.execAsync(`CREATE TRIGGER fail BEFORE INSERT ON outbox
      BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
    await expect(editHike(db, USER, id, EDIT)).rejects.toThrow('disk full');
    expect((await getHike(db, id))?.title).toBeNull();
  });

  it('leaves the queue with the hike when that is deleted', async () => {
    await editHike(db, USER, id, EDIT);
    await deleteHikeEverywhere(db, USER, id);
    expect(await queue()).toEqual([['hike_delete', id]]);
  });
});

describe('settleHikeEdit', () => {
  const server = { title: 'Theirs', visibility: 'followers', clientUpdatedAt: 9000 } as const;

  it("saves the server's version and empties the queue", async () => {
    await editHike(db, USER, id, EDIT, 5000);
    expect(await settleHikeEdit(db, id, 5000, server)).toBe(true);
    expect(await getHike(db, id)).toMatchObject(server);
    expect(await queue()).toEqual([]);
  });

  it('keeps a newer edit and its place in the queue', async () => {
    await editHike(db, USER, id, { title: 'Sent', visibility: 'public' }, 5000);
    await editHike(db, USER, id, EDIT, 6000);
    expect(await settleHikeEdit(db, id, 5000, server)).toBe(false);
    expect(await getHike(db, id)).toMatchObject(EDIT);
    expect(await queue()).toEqual([['hike_edit', id]]);
  });

  it('can be moved past a server time, never back', async () => {
    await moveEditPast(db, id, 8000);
    expect((await getHike(db, id))?.clientUpdatedAt).toBe(8001);
    await moveEditPast(db, id, 10);
    expect((await getHike(db, id))?.clientUpdatedAt).toBe(8001);
  });
});

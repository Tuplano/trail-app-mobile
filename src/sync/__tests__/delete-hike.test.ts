import * as Network from 'expo-network';

import { queryClient } from '@/api/query-client';
import { getDb } from '@/db/database';
import { createHike, createImportedHike, getHike, setHikeStatus, setSyncStatus } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import { enqueueUnsyncedHikes, makeAllDue } from '@/db/outbox';
import { createPost } from '@/db/posts';
import { createTestDb } from '@/db/__tests__/test-db';
import { addTrackPoints } from '@/db/track-points';
import type { Db } from '@/db/types';
import { useAuthStore } from '@/features/auth/auth-store';
import { FEED_QUERY_KEY } from '@/features/feed/feed-api';
import { toGpx } from '@/features/gpx/gpx';
import { deleteHikeFromHistory } from '@/features/history/delete-hike';
import { useRecorderStore } from '@/tracking/recorder-store';

import { downloadHikes } from '../download-hikes';
import { requestSync, retryUploads } from '../sync';
import { INITIAL_SYNC_SNAPSHOT, useSyncStatusStore } from '../sync-status-store';

/*
 * Deleting a hike (F05): it leaves the phone at once, the server as soon as
 * there is signal, and never comes back, whatever was going on meanwhile.
 *
 * Everything on the phone is real: SQLite, the outbox, the sync runs, the
 * recorder and the API client. The server is a small fake that follows the
 * real one's rules for hikes and posts (trail-app-api, hikes.service.ts).
 */

const mockFiles = new Set<string>();
const mockUpload = jest.fn(async () => {});
jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    delete() {
      mockFiles.delete(this.uri);
    }
    async upload() {
      if (!this.exists) throw new Error('No such file');
      await mockUpload();
      return { status: 200 };
    }
  },
}));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) =>
    new Uint8Array(jest.requireActual('node:crypto').randomBytes(count)),
}));
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(),
  addNetworkStateListener: jest.fn(),
  NetworkStateType: { WIFI: 'WIFI', ETHERNET: 'ETHERNET', CELLULAR: 'CELLULAR' },
}));
jest.mock('@/db/database', () => ({ getDb: jest.fn() }));
jest.mock('@/tracking/location-permission', () => ({ requireLocationAccess: async () => {} }));
jest.mock('@/tracking/location-task', () => ({
  startLocationUpdates: async () => {},
  stopLocationUpdates: async () => {},
}));

const T0 = Date.UTC(2026, 10, 9, 6, 0, 0);

type ServerHike = { owner: string; finished: boolean; deleted: boolean; posted: boolean };
let hikes: Map<string, ServerHike>;
let log: string[];
/** Runs once the server handled a request, before the phone hears; may replace the answer. */
let during: (request: string) => Promise<Response | void>;
let db: Db;
let warn: jest.SpyInstance;
/** New accounts per test: sync remembers whose past hikes it has downloaded. */
let testNumber = 0;
let A: string;
let B: string;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const notFound = () => json({ error: { code: 'HIKE_NOT_FOUND', message: 'Hike not found' } }, 404);

function serve(method: string, path: string, user: string, body: Record<string, unknown>) {
  if (path === '/hikes') {
    const items = [...hikes].filter(([, h]) => h.owner === user && h.finished && !h.deleted);
    return json({ items: items.map(([id]) => listed(id)), nextCursor: null });
  }
  if (path === '/uploads/presign') {
    return json({ uploadUrl: 'https://storage.test/put', key: 'key', headers: {} });
  }
  const id = path === '/posts' ? String(body.hikeId) : path.split('/')[2];
  const action = path.split('/')[3];
  const hike = hikes.get(id);
  const mine = hike?.owner === user;
  if (method === 'DELETE') {
    if (!hike || !mine) return notFound();
    hike.deleted = true;
    return new Response(null, { status: 204 });
  }
  if (hike && (!mine || hike.deleted)) return notFound();
  if (method === 'PUT') {
    if (!hike) hikes.set(id, { owner: user, finished: false, deleted: false, posted: false });
    if (action === 'import') hikes.get(id)!.finished = true;
    return json({});
  }
  if (!hike) return notFound();
  if (path === '/posts') hike.posted = true;
  if (action === 'finish') {
    if (!body.totalPoints) return json({ error: { code: 'VALIDATION_FAILED', message: '' } }, 400);
    hike.finished = true;
  }
  if (action === 'sync-status') return json({ highestContinuousSeq: null });
  if (action === 'gpx') return gpx();
  return json({ status: 'finished' });
}

const listed = (id: string) => ({
  id,
  title: id,
  status: 'finished',
  visibility: 'private',
  source: 'recorded',
  startedAt: new Date(T0).toISOString(),
  endedAt: new Date(T0 + 60_000).toISOString(),
  clientUpdatedAt: new Date(T0).toISOString(),
  postId: null,
});
const gpx = () => new Response(toGpx({ points: [{ recordedAt: T0, lat: 16.5, lng: 120.5 }] }));

async function fakeFetch(input: Request | string, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : input.url;
  const { method, headers } = typeof input === 'string' ? init! : input;
  const text = typeof input === 'string' ? '' : await input.text();
  const path = new URL(url).pathname.replace('/api/v1', '');
  const user = new Headers(headers).get('Authorization')?.replace('Bearer ', '') ?? 'nobody';
  const request = `${method} ${path.replace(/^\/hikes\/[^/]+/, '/hikes/{id}')}`;
  log.push(`${request} as ${user}`);
  const answer = serve(method!, path, user, text ? JSON.parse(text) : {});
  return (await during(request)) ?? answer;
}

/** Does `action` once, while the first request matching `stage` is on its way. */
function whileSending(stage: string, action: () => Promise<Response | void>): void {
  let done = false;
  during = async (request) => {
    if (done || request !== stage) return undefined;
    done = true;
    return action();
  };
}

const signIn = (id: string) =>
  useAuthStore.getState().signIn({ accessToken: id, refreshToken: id, user: { id } } as never);
const signOut = () => useAuthStore.getState().clear();
const setOnline = (online: boolean) =>
  jest.mocked(Network.getNetworkStateAsync).mockResolvedValue({
    isConnected: online,
    isInternetReachable: online,
    type: Network.NetworkStateType.WIFI,
  });

/** A finished hike of the account, queued for upload. */
async function finishedHike(userId = A, startedAt = T0): Promise<string> {
  const { id } = await createHike(db, userId, startedAt);
  await addTrackPoints(db, id, [{ recordedAt: startedAt, lat: 14.6, lng: 121 }]);
  await setHikeStatus(db, id, 'finished', startedAt + 1000);
  await enqueueUnsyncedHikes(db, userId, 0);
  return id;
}
async function uploadedHike(userId = A): Promise<string> {
  const id = await finishedHike(userId);
  await requestSync();
  expect(hikes.get(id)).toMatchObject({ finished: true, deleted: false });
  log = [];
  return id;
}
async function share(hikeId: string): Promise<string[]> {
  const photos = ['p1', 'p2'].map((id) => ({
    id,
    fileUri: `file:///${id}.jpg`,
    contentType: 'image/jpeg' as const,
    sizeBytes: 10,
  }));
  for (const photo of photos) mockFiles.add(photo.fileUri);
  await createPost(db, { hikeId, caption: null, visibility: 'public', photos }, 0);
  return photos.map((photo) => photo.fileUri);
}

const deletes = () => log.filter((line) => line.startsWith('DELETE'));
const TABLES = ['hikes', 'track_points', 'posts', 'post_photos', 'outbox', 'hike_deletions'];
async function expectNothingLeft() {
  for (const table of TABLES) {
    expect([table, await db.getAllAsync(`SELECT * FROM ${table}`)]).toEqual([table, []]);
  }
  expect([...mockFiles]).toEqual([]);
}
const waitingDeletions = () => db.getAllAsync('SELECT hike_id, user_id FROM hike_deletions');

beforeEach(async () => {
  jest.clearAllMocks();
  mockFiles.clear();
  mockUpload.mockImplementation(async () => {});
  hikes = new Map();
  log = [];
  during = async () => {};
  globalThis.fetch = fakeFetch as unknown as typeof fetch;
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'info').mockImplementation(() => {});
  useSyncStatusStore.getState().update(INITIAL_SYNC_SNAPSHOT);
  useRecorderStore.getState().reset();
  queryClient.clear();
  db = createTestDb();
  await prepareDatabase(db);
  jest.mocked(getDb).mockResolvedValue(db as never);
  setOnline(true);
  testNumber++;
  A = `A${testNumber}`;
  B = `B${testNumber}`;
  await signIn(A);
});

describe('deleting an uploaded hike', () => {
  it('works offline, survives a restart, and reaches the server once back online', async () => {
    const id = await uploadedHike();
    setOnline(false);

    await deleteHikeFromHistory(id);
    await requestSync();

    expect(await getHike(db, id)).toBeNull();
    expect(log).toEqual([]);
    expect(useSyncStatusStore.getState()).toMatchObject({ waiting: 0, backingOff: 0, failed: 0 });

    // The app restarts: only the database is left, and it's opened again.
    useSyncStatusStore.getState().update(INITIAL_SYNC_SNAPSHOT);
    useRecorderStore.getState().reset();
    await prepareDatabase(db);
    // The server still lists it. It isn't downloaded, now or after the deletion.
    expect(await downloadHikes(db, A)).toEqual({ saved: 0, remaining: 0 });

    setOnline(true);
    await requestSync();
    expect(deletes()).toEqual([`DELETE /hikes/{id} as ${A}`]);
    expect(hikes.get(id)?.deleted).toBe(true);
    expect(useSyncStatusStore.getState().lastDeleteAt).not.toBeNull();
    await expectNothingLeft();

    expect(await downloadHikes(db, A)).toEqual({ saved: 0, remaining: 0 });
    await requestSync();
    expect(deletes()).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['a 500', async () => json({}, 500)],
    ['a 403', async () => json({ error: { code: 'FORBIDDEN', message: 'No' } }, 403)],
    ['a 404 that is not about the hike', async () => new Response('No tunnel', { status: 404 })],
    ['a lost connection', () => Promise.reject(new TypeError('Network request failed'))],
  ])('is tried again after %s', async (_what, reply) => {
    const id = await uploadedHike();
    during = async (request) => (request === 'DELETE /hikes/{id}' ? reply() : undefined);
    await deleteHikeFromHistory(id);
    await requestSync();

    expect(await waitingDeletions()).toEqual([{ hike_id: id, user_id: A }]);
    expect(await db.getAllAsync('SELECT kind, attempts FROM outbox')).toEqual([
      { kind: 'hike_delete', attempts: 1 },
    ]);
    expect(useSyncStatusStore.getState()).toMatchObject({ waiting: 0, backingOff: 0, failed: 0 });

    during = async () => {};
    await makeAllDue(db, A);
    await requestSync();
    expect(deletes()).toHaveLength(2);
    await expectNothingLeft();
  });

  it("isn't undone by a list of hikes fetched just before", async () => {
    const id = await uploadedHike();
    whileSending('GET /hikes', () => deleteHikeFromHistory(id));

    expect(await downloadHikes(db, A)).toEqual({ saved: 0, remaining: 0 });

    await requestSync();
    expect(hikes.get(id)?.deleted).toBe(true);
    await expectNothingLeft();
  });

  it('takes its post and photos along, also from the loaded feed', async () => {
    const id = await uploadedHike();
    await share(id);
    await requestSync();
    expect(hikes.get(id)?.posted).toBe(true);
    const page = (...ids: string[]) => ({
      pages: [{ items: ids.map((hike) => ({ id: `post-${hike}`, hike: { id: hike } })) }],
    });
    queryClient.setQueryData(FEED_QUERY_KEY, page(id, 'other'));
    setOnline(false);

    await deleteHikeFromHistory(id);

    expect(queryClient.getQueryData(FEED_QUERY_KEY)).toEqual(page('other'));
    await requestSync();
    setOnline(true);
    await requestSync();
    expect(hikes.get(id)?.deleted).toBe(true);
    await expectNothingLeft();
  });

  it('leaves the hike where it was when the phone cannot delete it', async () => {
    const id = await uploadedHike();
    await db.execAsync(`CREATE TRIGGER fail BEFORE INSERT ON hike_deletions
      BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
    await expect(deleteHikeFromHistory(id)).rejects.toThrow('disk full');
    expect(await getHike(db, id)).not.toBeNull();

    await db.execAsync('DROP TRIGGER fail');
    await deleteHikeFromHistory(id); // tapped again
    await requestSync();
    await expectNothingLeft();
  });
});

describe('deleting while something is uploading', () => {
  const expectDeletedAfter = async (id: string) => {
    expect(deletes()).toHaveLength(1);
    expect(log.at(-1)).toBe(`DELETE /hikes/{id} as ${A}`);
    expect(hikes.get(id)?.deleted).toBe(true);
    await expectNothingLeft();
    expect(useSyncStatusStore.getState()).toMatchObject({ waiting: 0, failed: 0 });
    expect(warn).not.toHaveBeenCalled();
  };
  const lost = () => Promise.reject(new TypeError('Network request failed'));

  const HIKE_STAGES = [
    'PUT /hikes/{id}',
    'GET /hikes/{id}/sync-status',
    'POST /hikes/{id}/points',
    'POST /hikes/{id}/finish',
  ];
  it.each(HIKE_STAGES.flatMap((stage) => [
    { stage, reply: 'an answer', then: async () => {} },
    { stage, reply: 'no answer', then: lost },
    { stage, reply: 'a refusal', then: async () => json({}, 400) },
  ]))('its hike: $stage, with $reply', async ({ stage, then }) => {
    const id = await finishedHike();
    whileSending(stage, async () => {
      await deleteHikeFromHistory(id);
      return then();
    });
    await requestSync();
    // Nothing more of the upload, except the question already due after PUT.
    expect(log.filter((line) => line.includes('/finish'))).toHaveLength(
      stage.endsWith('finish') ? 1 : 0,
    );
    await expectDeletedAfter(id);
  });

  it.each([
    { stage: 'PUT /hikes/{id}', reply: 'an answer', then: async () => {} },
    { stage: 'POST /uploads/presign', reply: 'an answer', then: async () => {} },
    { stage: 'the photo', reply: 'an answer', then: async () => {} },
    { stage: 'the photo', reply: 'no answer', then: lost },
    { stage: 'POST /posts', reply: 'an answer', then: async () => {} },
    { stage: 'POST /posts', reply: 'a refusal', then: async () => json({}, 400) },
  ])('its post: $stage, with $reply', async ({ stage, then }) => {
    const id = await uploadedHike();
    await share(id);
    const act = async () => {
      await deleteHikeFromHistory(id);
      return then();
    };
    if (stage === 'the photo') mockUpload.mockImplementationOnce(act as () => Promise<void>);
    else whileSending(stage, act);
    await requestSync();
    // The post isn't put online for a moment first.
    expect(hikes.get(id)?.posted).toBe(stage === 'POST /posts');
    await expectDeletedAfter(id);
  });

  it.each([
    { reply: 'an answer', then: async () => {} },
    { reply: 'no answer', then: lost },
    { reply: 'a refusal', then: async () => json({}, 400) },
  ])('its GPX file, with $reply', async ({ then }) => {
    mockFiles.add('file:///i.gpx');
    await createImportedHike(db, {
      id: 'imported',
      userId: A,
      title: null,
      startedAt: T0,
      endedAt: T0 + 1000,
      fileUri: 'file:///i.gpx',
      stats: { distanceM: 0, elevationGainM: 0, movingTimeS: 0 },
      points: [{ recordedAt: T0, lat: 16.5, lng: 120.5 }],
    });
    await enqueueUnsyncedHikes(db, A, 0);
    whileSending('PUT /hikes/{id}/import', async () => {
      await deleteHikeFromHistory('imported');
      return then();
    });
    await requestSync();
    await expectDeletedAfter('imported');
  });

  it('its final numbers', async () => {
    const id = await uploadedHike();
    whileSending('GET /hikes/{id}', async () => {
      await deleteHikeFromHistory(id);
      return json({ status: 'processed', distanceM: 5, movingTimeS: 5, elevationGainM: 5 });
    });
    await requestSync();
    await expectDeletedAfter(id);
  });
});

it('a hike the server never got is only deleted, not uploaded first', async () => {
  const id = await finishedHike();
  await share(id);
  await deleteHikeFromHistory(id);
  await requestSync();
  expect(log.filter((line) => !line.startsWith('GET /hikes as'))).toEqual([
    `DELETE /hikes/{id} as ${A}`,
  ]);
  expect(hikes.size).toBe(0);
  await expectNothingLeft();
});

describe('two accounts on one phone', () => {
  it("A's deletion waits for A, and is never sent as B", async () => {
    const id = await uploadedHike();
    setOnline(false);
    await deleteHikeFromHistory(id);
    await requestSync();
    setOnline(true);
    await signOut();
    await signIn(B);

    await requestSync();
    expect(deletes()).toEqual([]);
    expect(await waitingDeletions()).toEqual([{ hike_id: id, user_id: A }]);

    await signOut();
    await signIn(A);
    await requestSync();
    expect(deletes()).toEqual([`DELETE /hikes/{id} as ${A}`]);
    expect(await waitingDeletions()).toEqual([]);
  });

  it("isn't sent when B signs in during an earlier request", async () => {
    const id = await uploadedHike();
    await finishedHike(A, T0 + 86_400_000);
    whileSending('PUT /hikes/{id}', async () => {
      await deleteHikeFromHistory(id);
      await signOut();
      await signIn(B);
    });
    await requestSync();
    expect(deletes()).toEqual([]);
    expect(await db.getAllAsync("SELECT attempts FROM outbox WHERE kind = 'hike_delete'")).toEqual([
      { attempts: 0 },
    ]);
  });

  it("B can't delete A's hike", async () => {
    const id = await uploadedHike();
    await signOut();
    await signIn(B);
    await expect(deleteHikeFromHistory(id)).rejects.toThrow();
    await requestSync();
    expect(await getHike(db, id)).not.toBeNull();
    expect(deletes()).toEqual([]);
  });
});

describe('a hike still on Record', () => {
  const recorder = () => useRecorderStore.getState();
  async function recordHike(): Promise<string> {
    await recorder().start();
    const id = recorder().hikeId!;
    await addTrackPoints(db, id, [{ recordedAt: Date.now(), lat: 14.6, lng: 121 }]);
    return id;
  }

  it('is deleted on the server by Discard, when Retry had uploaded it already', async () => {
    const id = await recordHike();
    await recorder().finish();
    await retryUploads();
    expect(hikes.get(id)).toMatchObject({ finished: true, deleted: false });

    await recorder().discard();
    await requestSync();

    expect(hikes.get(id)?.deleted).toBe(true);
    expect(await downloadHikes(db, A)).toEqual({ saved: 0, remaining: 0 });
    expect(await getHike(db, id)).toBeNull();
    await expectNothingLeft();
  });

  it('is discarded without signal', async () => {
    await recordHike();
    await recorder().finish();
    setOnline(false);
    await recorder().discard();
    await requestSync();
    expect(recorder()).toMatchObject({ status: 'idle', hikeId: null });
    expect(await db.getAllAsync('SELECT id FROM hikes')).toEqual([]);
    expect(log).toEqual([]);
  });

  it('is gone from Record too when deleted from History before it was saved', async () => {
    const id = await recordHike();
    await recorder().finish();
    await deleteHikeFromHistory(id);
    expect(recorder()).toMatchObject({ status: 'idle', hikeId: null, saving: false });
    await requestSync();
    await expectNothingLeft();
    await recorder().start(); // Record works as usual
    expect(recorder().status).toBe('recording');
  });

  it('leaves Record alone when another hike is deleted', async () => {
    const other = await uploadedHike();
    const id = await recordHike();
    await deleteHikeFromHistory(other);
    await requestSync();
    expect(recorder()).toMatchObject({ status: 'recording', hikeId: id });
    expect(await getHike(db, id)).not.toBeNull();
  });

  it("can't be deleted while recording or paused", async () => {
    const id = await recordHike();
    await expect(deleteHikeFromHistory(id)).rejects.toThrow();
    await recorder().pause();
    await expect(deleteHikeFromHistory(id)).rejects.toThrow();
    recorder().reset(); // also when Record doesn't know of it
    await expect(deleteHikeFromHistory(id)).rejects.toThrow();
    expect((await getHike(db, id))?.status).toBe('paused');
  });
});

it('a hike the server refused can be deleted too', async () => {
  const id = await finishedHike();
  await db.runAsync('DELETE FROM outbox');
  await setSyncStatus(db, id, 'failed');
  await deleteHikeFromHistory(id);
  await requestSync();
  expect(useSyncStatusStore.getState().failed).toBe(0);
  await expectNothingLeft();
});

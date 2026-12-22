import * as Network from 'expo-network';
import { Alert } from 'react-native';

import { queryClient } from '@/api/query-client';
import { getDb } from '@/db/database';
import { createHike, createImportedHike, getHike, setHikeStatus, setSyncStatus } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import { enqueueUnsyncedHikes, makeAllDue } from '@/db/outbox';
import { createPost, getPost, getPostForHike, listUnsentPosts } from '@/db/posts';
import { createTestDb } from '@/db/__tests__/test-db';
import { addTrackPoints } from '@/db/track-points';
import type { Db } from '@/db/types';
import { useAuthStore } from '@/features/auth/auth-store';
import { FEED_QUERY_KEY } from '@/features/feed/feed-api';
import { toGpx } from '@/features/gpx/gpx';
import { deleteHikeFromHistory } from '@/features/history/delete-hike';
import { editHikeFromHistory } from '@/features/history/edit-hike';
import { confirmDeletePost, deletePost } from '@/features/posts/delete-post';
import { useRecorderStore } from '@/tracking/recorder-store';

import { AccountChangedError } from '../account-guard';
import { downloadHikes } from '../download-hikes';
import { requestSync, retryHikeUpload } from '../sync';
import { INITIAL_SYNC_SNAPSHOT, useSyncStatusStore } from '../sync-status-store';
import { uploadPostDelete } from '../upload-post-delete';

/*
 * Taking a share back (F06): editing a hike's name and audience, and deleting
 * its post while the hike stays. Both work offline and reach the server
 * whatever was going on meanwhile.
 *
 * Everything on the phone is real: SQLite, the outbox, the sync runs, the
 * recorder and the API client. The server is a small fake that follows the
 * real one's rules (trail-app-api, hikes.service.ts and posts.service.ts):
 * the newest clientUpdatedAt wins, one live post per hike, no id used twice.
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

type ServerHike = {
  owner: string;
  title: string | null;
  visibility: string;
  clientUpdatedAt: number;
  createdAt: number;
  source: 'recorded' | 'imported';
  finished: boolean;
  deleted: boolean;
};
type ServerPost = { owner: string; hikeId: string; deleted: boolean };
let hikes: Map<string, ServerHike>;
let posts: Map<string, ServerPost>;
let log: string[];
/** Runs once the server handled a request, before the phone hears; may replace the answer. */
let during: (request: string) => Promise<Response | void>;
let db: Db;
let warn: jest.SpyInstance;
let testNumber = 0;
let A: string;
let B: string;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const refuse = (status: number, code: string) => json({ error: { code, message: code } }, status);
const iso = (ms: number) => new Date(ms).toISOString();
const livePost = (hikeId: string) =>
  [...posts].find(([, p]) => p.hikeId === hikeId && !p.deleted)?.[0] ?? null;
const shown = (id: string) => {
  const hike = hikes.get(id)!;
  return {
    id,
    title: hike.title,
    visibility: hike.visibility,
    source: hike.source,
    status: hike.finished ? 'finished' : 'recording',
    startedAt: iso(T0),
    endedAt: iso(T0 + 1000),
    clientUpdatedAt: iso(hike.clientUpdatedAt),
    createdAt: iso(hike.createdAt),
    postId: livePost(id),
  };
};

function serve(method: string, path: string, user: string, body: any): Response {
  if (path === '/hikes') {
    const mine = [...hikes].filter(([, h]) => h.owner === user && h.finished && !h.deleted);
    return json({ items: mine.map(([id]) => shown(id)), nextCursor: null });
  }
  if (path === '/uploads/presign') {
    return json({ uploadUrl: 'https://storage.test/put', key: 'key', headers: {} });
  }
  const [, what, id, action] = path.split('/');
  if (what === 'posts' && method === 'DELETE') {
    const post = posts.get(id);
    if (post?.owner !== user) return refuse(404, 'POST_NOT_FOUND');
    post.deleted = true;
    return new Response(null, { status: 204 });
  }
  if (what === 'posts') {
    const existing = posts.get(body.id);
    if (existing) return existing.deleted ? refuse(409, 'POST_ID_TAKEN') : json({ id: body.id }, 200);
    const hike = hikes.get(body.hikeId);
    if (!hike || hike.owner !== user || hike.deleted) return refuse(404, 'HIKE_NOT_FOUND');
    if (livePost(body.hikeId)) return refuse(409, 'HIKE_ALREADY_POSTED');
    posts.set(body.id, { owner: user, hikeId: body.hikeId, deleted: false });
    return json({ id: body.id }, 201);
  }
  const hike = hikes.get(id);
  if (hike && hike.owner !== user) return refuse(404, 'HIKE_NOT_FOUND');
  if (method === 'DELETE') {
    if (!hike) return refuse(404, 'HIKE_NOT_FOUND');
    hike.deleted = true;
    return new Response(null, { status: 204 });
  }
  if (hike?.deleted) return refuse(404, 'HIKE_NOT_FOUND');
  if (action === 'import') {
    // Stamped with the server's own clock, which is what makes imports special.
    if (!hike) {
      const now = Date.now();
      hikes.set(id, {
        owner: user,
        title: body?.title ?? null,
        visibility: body?.visibility ?? 'private',
        clientUpdatedAt: now,
        createdAt: now,
        source: 'imported',
        finished: true,
        deleted: false,
      });
    }
    return json(shown(id));
  }
  if (method === 'PUT') {
    const time = Date.parse(body.clientUpdatedAt);
    if (!hike) {
      hikes.set(id, {
        owner: user,
        title: body.title,
        visibility: body.visibility,
        clientUpdatedAt: time,
        createdAt: Date.now(),
        source: 'recorded',
        finished: false,
        deleted: false,
      });
    } else if (hike.clientUpdatedAt < time) {
      Object.assign(hike, {
        title: body.title,
        visibility: body.visibility,
        clientUpdatedAt: time,
      });
    }
    return json(shown(id));
  }
  if (!hike) return refuse(404, 'HIKE_NOT_FOUND');
  if (action === 'finish') hike.finished = true;
  if (action === 'sync-status') return json({ highestContinuousSeq: null });
  if (action === 'gpx') {
    return new Response(toGpx({ points: [{ recordedAt: T0, lat: 16.5, lng: 120.5 }] }));
  }
  return json(shown(id));
}

async function fakeFetch(input: Request | string, init?: RequestInit): Promise<Response> {
  const isForm = typeof input === 'string';
  const { method, headers } = isForm ? init! : input;
  const form = isForm ? (init!.body as FormData) : null;
  const text = isForm ? '' : await input.text();
  // React Native's FormData has getParts, Node's has get.
  const field = (name: string): string | undefined =>
    (form as any)?.getParts
      ? (form as any).getParts().find((part: any) => part.fieldName === name)?.string
      : ((form?.get(name) as string | null) ?? undefined);
  const body = form
    ? { title: field('title'), visibility: field('visibility') }
    : text
      ? JSON.parse(text)
      : {};
  const path = new URL(isForm ? input : input.url).pathname.replace('/api/v1', '');
  const user = new Headers(headers).get('Authorization')?.replace('Bearer ', '') ?? 'nobody';
  const request = `${method} ${path.replace(/^\/(hikes|posts)\/[^/]+/, '/$1/{id}')}`;
  log.push(`${request} as ${user}`);
  const answer = serve(method!, path, user, body);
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
/** Every request matching `stage` gets this answer. */
const answering = (stage: string, reply: () => Promise<Response>) => {
  during = async (request) => (request === stage ? reply() : undefined);
};
const lost = () => Promise.reject(new TypeError('Network request failed'));

const signIn = (id: string) =>
  useAuthStore.getState().signIn({ accessToken: id, refreshToken: id, user: { id } } as never);
const signOut = () => useAuthStore.getState().clear();
const switchTo = async (id: string) => {
  await signOut();
  await signIn(id);
};
const setOnline = (online: boolean) =>
  jest.mocked(Network.getNetworkStateAsync).mockResolvedValue({
    isConnected: online,
    isInternetReachable: online,
    type: Network.NetworkStateType.WIFI,
  });

async function finishedHike(userId = A, startedAt = T0): Promise<string> {
  const { id } = await createHike(db, userId, startedAt);
  await addTrackPoints(db, id, [{ recordedAt: startedAt, lat: 14.6, lng: 121 }]);
  await setHikeStatus(db, id, 'finished', startedAt + 1000);
  await enqueueUnsyncedHikes(db, userId, 0);
  return id;
}
async function uploadedHike(): Promise<string> {
  const id = await finishedHike();
  await requestSync();
  expect(hikes.get(id)?.finished).toBe(true);
  log = [];
  return id;
}
async function share(hikeId: string, photo = 'p1'): Promise<string> {
  const fileUri = `file:///${photo}.jpg`;
  mockFiles.add(fileUri);
  const photos = [{ id: photo, fileUri, contentType: 'image/jpeg' as const, sizeBytes: 10 }];
  return createPost(db, { hikeId, caption: null, visibility: 'public', photos });
}
async function sharedHike(): Promise<{ id: string; postId: string }> {
  const id = await uploadedHike();
  const postId = await share(id);
  await requestSync();
  expect(livePost(id)).toBe(postId);
  log = [];
  return { id, postId };
}
const queue = () => db.getAllAsync('SELECT kind, attempts FROM outbox ORDER BY id');
const sent = (request: string) => log.filter((line) => line.startsWith(`${request} as`));
const EDIT = 'PUT /hikes/{id}';
const HIDE = { title: 'Mine', visibility: 'private' } as const;

beforeEach(async () => {
  jest.clearAllMocks();
  mockFiles.clear();
  mockUpload.mockImplementation(async () => {});
  hikes = new Map();
  posts = new Map();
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
  A = `undoA${testNumber}`;
  B = `undoB${testNumber}`;
  await signIn(A);
});
afterEach(() => jest.restoreAllMocks());

describe('editing a hike', () => {
  it('works offline, also after a restart, and reaches the server once back online', async () => {
    const { id } = await sharedHike();
    const page = (title: string | null, visibility: string) => ({
      pages: [{ items: [{ id: 'x', hike: { id, title, visibility } }] }],
    });
    queryClient.setQueryData(FEED_QUERY_KEY, page(null, 'public'));
    setOnline(false);

    await editHikeFromHistory(id, { title: '  Mine ', visibility: 'private' });
    await requestSync();

    expect(await getHike(db, id)).toMatchObject(HIDE);
    expect(queryClient.getQueryData(FEED_QUERY_KEY)).toEqual(page('Mine', 'private'));
    expect(log).toEqual([]);
    expect(useSyncStatusStore.getState()).toMatchObject({
      waiting: 0,
      failed: 0,
      localChanges: 1,
      lastChangeAt: null,
    });

    useSyncStatusStore.getState().update(INITIAL_SYNC_SNAPSHOT);
    await prepareDatabase(db);
    setOnline(true);
    await requestSync();
    expect(hikes.get(id)).toMatchObject(HIDE);
    expect(sent(EDIT)).toHaveLength(1);
    expect(await queue()).toEqual([]);
    expect(useSyncStatusStore.getState().lastChangeAt).not.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('sends nothing when nothing changed', async () => {
    const id = await uploadedHike();
    await editHikeFromHistory(id, { title: ' ', visibility: 'private' });
    await requestSync();
    expect(sent(EDIT)).toEqual([]);
    expect(useSyncStatusStore.getState().localChanges).toBe(0);
  });

  it.each([
    'PUT /hikes/{id}',
    'GET /hikes/{id}/sync-status',
    'POST /hikes/{id}/points',
    'POST /hikes/{id}/finish',
  ])("isn't lost when made while the hike uploads: %s", async (stage) => {
    const id = await finishedHike();
    whileSending(stage, () => editHikeFromHistory(id, HIDE));
    await requestSync();
    expect(hikes.get(id)).toMatchObject({ ...HIDE, finished: true });
    expect(await queue()).toEqual([]);
  });

  it('waits for a hike that is backing off, without counting tries, then follows it', async () => {
    const id = await finishedHike();
    answering('POST /hikes/{id}/points', async () => json({}, 500));
    await requestSync();
    await editHikeFromHistory(id, HIDE);
    await requestSync();
    expect(await queue()).toEqual([
      { kind: 'hike', attempts: 1 },
      { kind: 'hike_edit', attempts: 0 },
    ]);

    // Only the hike's own wait ends; the edit was due all along, so it's first in line.
    during = async () => {};
    await db.runAsync("UPDATE outbox SET next_attempt_at = ? WHERE kind = 'hike'", [Date.now()]);
    await requestSync();
    expect(hikes.get(id)).toMatchObject({ ...HIDE, finished: true });
    expect(await queue()).toEqual([]);
  });

  it("isn't stuck on a hike the server refused; Retry uploads it as edited", async () => {
    const id = await finishedHike();
    whileSending('POST /hikes/{id}/points', async () => json({}, 400));
    await requestSync();
    expect((await getHike(db, id))?.syncStatus).toBe('failed');
    await editHikeFromHistory(id, HIDE);
    await requestSync();
    expect(await queue()).toEqual([]);

    await retryHikeUpload(id);
    expect(hikes.get(id)).toMatchObject({ ...HIDE, finished: true });
  });

  it("doesn't wait for a hike without a single point, which never uploads", async () => {
    const { id } = await createHike(db, A, T0);
    await setHikeStatus(db, id, 'finished', T0 + 1);
    await editHikeFromHistory(id, HIDE);
    await requestSync();
    expect(await queue()).toEqual([]);
  });

  it('is dropped with the hike when that is deleted, also while it is sent', async () => {
    const id = await uploadedHike();
    whileSending(EDIT, () => deleteHikeFromHistory(id));
    await editHikeFromHistory(id, HIDE);
    await requestSync();
    expect(sent(EDIT)).toHaveLength(1);
    expect(hikes.get(id)?.deleted).toBe(true);
    expect(await getHike(db, id)).toBeNull();
    expect(await queue()).toEqual([]);
  });

  it('sends a second edit made while the first is on its way', async () => {
    const id = await uploadedHike();
    whileSending(EDIT, () => editHikeFromHistory(id, HIDE));
    await editHikeFromHistory(id, { title: 'First', visibility: 'public' });
    await requestSync();
    expect(sent(EDIT)).toHaveLength(2);
    expect(hikes.get(id)).toMatchObject(HIDE);
    expect(await getHike(db, id)).toMatchObject(HIDE);
    expect(await queue()).toEqual([]);
  });

  it('sends a second edit when the answer to the first got lost', async () => {
    const id = await uploadedHike();
    whileSending(EDIT, async () => {
      await editHikeFromHistory(id, HIDE);
      return lost();
    });
    await editHikeFromHistory(id, { title: 'First', visibility: 'public' });
    await requestSync();
    await makeAllDue(db, A);
    await requestSync();
    expect(hikes.get(id)).toMatchObject(HIDE);
    expect(await queue()).toEqual([]);
  });

  it("shows the server's version when that was edited later on another phone", async () => {
    const id = await uploadedHike();
    const later = Date.now() + 60_000;
    Object.assign(hikes.get(id)!, {
      title: 'Theirs',
      visibility: 'followers',
      clientUpdatedAt: later,
    });
    await editHikeFromHistory(id, HIDE);
    await requestSync();
    const theirs = { title: 'Theirs', visibility: 'followers', clientUpdatedAt: later };
    expect(await getHike(db, id)).toMatchObject(theirs);
    expect(await queue()).toEqual([]);

    // From here an edit counts as newer, although this phone's clock is behind.
    await editHikeFromHistory(id, HIDE);
    await requestSync();
    expect(hikes.get(id)).toMatchObject(HIDE);
  });

  it("doesn't let the server's version replace an edit made meanwhile", async () => {
    const id = await uploadedHike();
    const server = hikes.get(id)!;
    Object.assign(server, { title: 'Theirs', clientUpdatedAt: Date.now() + 500 });
    jest.spyOn(Date, 'now').mockReturnValue(Date.now());
    whileSending(EDIT, async () => {
      jest.mocked(Date.now).mockReturnValue(server.clientUpdatedAt + 1000);
      await editHikeFromHistory(id, HIDE);
    });
    await editHikeFromHistory(id, { title: 'First', visibility: 'public' });
    await requestSync();
    expect(await getHike(db, id)).toMatchObject(HIDE);
    expect(server).toMatchObject(HIDE);
  });

  it('is done when the hike is gone on the server', async () => {
    const id = await uploadedHike();
    hikes.get(id)!.deleted = true;
    await editHikeFromHistory(id, HIDE);
    await requestSync();
    expect(sent(EDIT)).toHaveLength(1);
    expect(await queue()).toEqual([]);
  });

  it.each([
    ['a 400', async () => refuse(400, 'VALIDATION_FAILED')],
    ['a 403', async () => refuse(403, 'FORBIDDEN')],
    ['a 409', async () => refuse(409, 'CONFLICT')],
    ['a 404 that is not about the hike', async () => new Response('No tunnel', { status: 404 })],
    ['a 500', async () => json({}, 500)],
    ['a lost connection', lost],
  ])('is never given up on: %s', async (_what, reply) => {
    const id = await uploadedHike();
    whileSending(EDIT, reply);
    // What the server did before the answer went wrong doesn't matter here.
    await editHikeFromHistory(id, HIDE);
    await requestSync();
    expect(await queue()).toEqual([{ kind: 'hike_edit', attempts: 1 }]);
    await makeAllDue(db, A);
    await requestSync();
    expect(hikes.get(id)).toMatchObject(HIDE);
    expect(await queue()).toEqual([]);
  });

  describe('of an imported hike, which the server stamps with its own clock', () => {
    const HOUR = 3_600_000;
    async function importedHike() {
      mockFiles.add('file:///i.gpx');
      await createImportedHike(db, {
        id: 'imported',
        userId: A,
        title: 'From the file',
        startedAt: T0,
        endedAt: T0 + 1000,
        fileUri: 'file:///i.gpx',
        stats: { distanceM: 0, elevationGainM: 0, movingTimeS: 0 },
        points: [{ recordedAt: T0, lat: 16.5, lng: 120.5 }],
      });
      await enqueueUnsyncedHikes(db, A, 0);
    }

    it('counts although the phone’s clock is behind', async () => {
      await importedHike();
      await requestSync();
      const server = hikes.get('imported')!;
      server.clientUpdatedAt = server.createdAt = Date.now() + HOUR;
      await editHikeFromHistory('imported', HIDE);
      await requestSync();
      expect(server).toMatchObject(HIDE);
      expect(await getHike(db, 'imported')).toMatchObject(HIDE);
      expect(await queue()).toEqual([]);
    });

    it("isn't lost when made while the file uploads", async () => {
      await importedHike();
      whileSending('PUT /hikes/{id}/import', async () => {
        const server = hikes.get('imported')!;
        server.clientUpdatedAt = server.createdAt = Date.now() + 100;
        await editHikeFromHistory('imported', HIDE);
      });
      await requestSync();
      expect(hikes.get('imported')).toMatchObject(HIDE);
      expect(await getHike(db, 'imported')).toMatchObject(HIDE);
    });

    it('still gives way to a real edit made later on another phone', async () => {
      await importedHike();
      await requestSync();
      const server = hikes.get('imported')!;
      Object.assign(server, { title: 'Theirs', clientUpdatedAt: server.createdAt + HOUR });
      await editHikeFromHistory('imported', HIDE);
      await requestSync();
      expect((await getHike(db, 'imported'))?.title).toBe('Theirs');
    });
  });

  it('"Only me" is sent before a post whose photos were still uploading', async () => {
    const id = await uploadedHike();
    await share(id);
    const seenAtPost: string[] = [];
    mockUpload.mockImplementationOnce(() => editHikeFromHistory(id, HIDE));
    during = async (request) => {
      if (request === 'POST /posts') seenAtPost.push(hikes.get(id)!.visibility);
    };
    await requestSync();
    expect(seenAtPost).toEqual(['private']);
    expect(await queue()).toEqual([]);
  });

  it('also lets Record go of a hike that was not saved there yet', async () => {
    const recorder = () => useRecorderStore.getState();
    await recorder().start();
    const id = recorder().hikeId!;
    await addTrackPoints(db, id, [{ recordedAt: Date.now(), lat: 14.6, lng: 121 }]);
    await expect(editHikeFromHistory(id, HIDE)).rejects.toThrow(); // still recording
    await recorder().finish();
    await editHikeFromHistory(id, HIDE);
    expect(recorder()).toMatchObject({ status: 'idle', hikeId: null });
    await requestSync();
    expect(hikes.get(id)).toMatchObject({ ...HIDE, finished: true });
  });

  it("waits for its owner, is never sent as B, and B can't edit A's hike", async () => {
    const id = await uploadedHike();
    setOnline(false);
    await editHikeFromHistory(id, HIDE);
    await requestSync();
    await switchTo(B);
    setOnline(true);
    await requestSync();
    await expect(editHikeFromHistory(id, { title: 'B', visibility: 'public' })).rejects.toThrow();
    expect(sent(EDIT)).toEqual([]);
    expect(await queue()).toEqual([{ kind: 'hike_edit', attempts: 0 }]);

    await switchTo(A);
    await requestSync();
    expect(log.filter((line) => line.startsWith(EDIT))).toEqual([`${EDIT} as ${A}`]);
    expect(hikes.get(id)).toMatchObject(HIDE);
  });
});

it('stops, with the edit kept, when B signs in between two sends of A’s edits', async () => {
  const id = await uploadedHike();
  whileSending(EDIT, async () => {
    await editHikeFromHistory(id, HIDE);
    await switchTo(B);
  });
  await editHikeFromHistory(id, { title: 'First', visibility: 'public' });
  await requestSync();
  expect(log.filter((line) => line.startsWith(EDIT))).toEqual([`${EDIT} as ${A}`]);
  expect(await queue()).toEqual([{ kind: 'hike_edit', attempts: 0 }]);

  await switchTo(A);
  await requestSync();
  expect(hikes.get(id)).toMatchObject(HIDE);
});

describe('deleting a post', () => {
  const DELETE = 'DELETE /posts/{id}';
  const expectOnlyHikeLeft = async (id: string) => {
    expect(livePost(id)).toBeNull();
    expect(hikes.get(id)).toMatchObject({ deleted: false, visibility: 'private' });
    expect(await getHike(db, id)).toMatchObject({ serverPostId: null, visibility: 'private' });
    for (const table of ['posts', 'post_photos', 'outbox', 'post_deletions']) {
      expect([table, await db.getAllAsync(`SELECT * FROM ${table}`)]).toEqual([table, []]);
    }
    expect([...mockFiles]).toEqual([]);
  };

  it('works offline, also after a restart, and reaches the server once back online', async () => {
    const { id } = await sharedHike();
    const page = (...ids: string[]) => ({
      pages: [{ items: ids.map((hike) => ({ id: `post-${hike}`, hike: { id: hike } })) }],
    });
    queryClient.setQueryData(FEED_QUERY_KEY, page(id, 'other'));
    setOnline(false);

    await deletePost({ hikeId: id });
    await requestSync();

    expect(queryClient.getQueryData(FEED_QUERY_KEY)).toEqual(page('other'));
    expect(await getPostForHike(db, id)).toBeNull();
    expect(log).toEqual([]);
    expect(useSyncStatusStore.getState()).toMatchObject({ waiting: 0, localChanges: 1 });

    useSyncStatusStore.getState().update(INITIAL_SYNC_SNAPSHOT);
    await prepareDatabase(db);
    setOnline(true);
    await requestSync();
    expect(sent(DELETE)).toHaveLength(1);
    expect(useSyncStatusStore.getState().lastChangeAt).not.toBeNull();
    // The hike is still there, so XP and badges aren't asked for again.
    expect(useSyncStatusStore.getState().lastDeleteAt).toBeNull();
    await expectOnlyHikeLeft(id);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['a 500', async () => json({}, 500)],
    ['a 403', async () => refuse(403, 'FORBIDDEN')],
    ['a 404 that is not about the post', async () => new Response('No tunnel', { status: 404 })],
    ['a lost connection', lost],
  ])('is tried again after %s', async (_what, reply) => {
    const { id } = await sharedHike();
    answering(DELETE, reply);
    await deletePost({ hikeId: id });
    await requestSync();
    expect(await queue()).toEqual([{ kind: 'post_delete', attempts: 1 }]);
    during = async () => {};
    await makeAllDue(db, A);
    await requestSync();
    await expectOnlyHikeLeft(id);
  });

  it.each([
    { stage: 'PUT /hikes/{id}', reply: 'an answer', then: async () => {} },
    { stage: 'POST /uploads/presign', reply: 'an answer', then: async () => {} },
    { stage: 'the photo', reply: 'an answer', then: async () => {} },
    { stage: 'the photo', reply: 'no answer', then: lost },
    { stage: 'POST /posts', reply: 'an answer', then: async () => {} },
    { stage: 'POST /posts', reply: 'no answer', then: lost },
    { stage: 'POST /posts', reply: 'a refusal', then: async () => json({}, 400) },
  ])('while it uploads: $stage, with $reply', async ({ stage, then }) => {
    const id = await uploadedHike();
    await share(id);
    const act = async () => {
      await deletePost({ hikeId: id });
      return then();
    };
    if (stage === 'the photo') mockUpload.mockImplementationOnce(act as () => Promise<void>);
    else whileSending(stage, act);
    await requestSync();
    expect(sent('POST /posts')).toHaveLength(stage === 'POST /posts' ? 1 : 0);
    expect(log.filter((line) => /posts/.test(line)).at(-1)).toBe(`${DELETE} as ${A}`);
    await expectOnlyHikeLeft(id);
    expect(warn).not.toHaveBeenCalled();
  });

  it('whose upload lost its answer reaches the server too', async () => {
    const id = await uploadedHike();
    await share(id);
    whileSending('POST /posts', lost);
    await requestSync();
    expect((await listUnsentPosts(db, A))[0].syncStatus).toBe('pending'); // yet the server has it
    expect(livePost(id)).not.toBeNull();
    await deletePost({ hikeId: id });
    await requestSync();
    await expectOnlyHikeLeft(id);
  });

  it('made on another phone, also one whose hike is not on this phone', async () => {
    const { id, postId } = await sharedHike();
    await db.runAsync('DELETE FROM hikes'); // as on a new phone
    queryClient.clear();
    await deletePost({ hikeId: id, postId });
    // The list of past hikes still has the post when the hike is downloaded.
    expect(await downloadHikes(db, A)).toEqual({ saved: 1, remaining: 0 });
    expect(await getHike(db, id)).toMatchObject({ serverPostId: null });
    await requestSync();
    expect(livePost(id)).toBeNull();
    expect(await queue()).toEqual([]);
    // The known limit: without the hike here, nothing says what to send with "Only me".
    expect(sent(EDIT)).toEqual([]);
    expect(hikes.get(id)?.visibility).toBe('public');
  });

  it('of a hike downloaded with its post', async () => {
    const { id } = await sharedHike();
    await db.runAsync('DELETE FROM hikes');
    await downloadHikes(db, A);
    expect((await getHike(db, id))?.serverPostId).not.toBeNull();
    await deletePost({ hikeId: id });
    await requestSync();
    await expectOnlyHikeLeft(id);
  });

  it('then the hike, before either reached the server', async () => {
    const { id } = await sharedHike();
    setOnline(false);
    await deletePost({ hikeId: id });
    await deleteHikeFromHistory(id);
    await requestSync();
    setOnline(true);
    await requestSync();
    expect(livePost(id)).toBeNull();
    expect(hikes.get(id)?.deleted).toBe(true);
    expect(await queue()).toEqual([]);
    expect(await db.getAllAsync('SELECT * FROM post_deletions')).toEqual([]);
  });

  describe('and sharing the hike again', () => {
    it('waits while the deletion backs off, without a failure, then posts', async () => {
      const { id, postId } = await sharedHike();
      answering(DELETE, async () => json({}, 500));
      await deletePost({ hikeId: id });
      await requestSync();
      const again = await share(id, 'p2');
      await requestSync();
      await requestSync();

      expect(again).not.toBe(postId);
      expect(sent('POST /posts')).toEqual([]);
      expect(await getPost(db, again)).toMatchObject({ syncStatus: 'pending' });
      expect(await queue()).toEqual([
        { kind: 'post_delete', attempts: 1 },
        { kind: 'post', attempts: 0 },
      ]);

      // Only the deletion's wait ends. The post was due before it, and goes in the same run.
      during = async () => {};
      await db.runAsync("UPDATE outbox SET next_attempt_at = ? WHERE kind = 'post_delete'", [
        Date.now(),
      ]);
      await requestSync();
      expect(posts.get(postId)?.deleted).toBe(true);
      expect(livePost(id)).toBe(again);
      expect((await getPost(db, again))?.syncStatus).toBe('synced');
      expect(await queue()).toEqual([]);
    });

    it('works while the old post is still uploading', async () => {
      const id = await uploadedHike();
      const first = await share(id);
      let again = '';
      whileSending('POST /posts', async () => {
        await deletePost({ hikeId: id });
        again = await share(id, 'p2');
      });
      await requestSync();
      expect(posts.get(first)?.deleted).toBe(true);
      expect(livePost(id)).toBe(again);
      expect(await queue()).toEqual([]);
    });
  });

  it("waits for its owner, is never sent as B, and B can't delete A's post", async () => {
    const { id, postId } = await sharedHike();
    await switchTo(B);
    await expect(deletePost({ hikeId: id, postId })).rejects.toThrow();
    await switchTo(A);
    setOnline(false);
    await deletePost({ hikeId: id });
    await requestSync();
    await switchTo(B);
    setOnline(true);
    await requestSync();
    expect(sent(DELETE)).toEqual([]);
    expect(sent(EDIT)).toEqual([]);
    expect(await queue()).toEqual([
      { kind: 'hike_edit', attempts: 0 },
      { kind: 'post_delete', attempts: 0 },
    ]);

    await switchTo(A);
    await requestSync();
    expect(sent(DELETE)).toEqual([`${DELETE} as ${A}`]);
    await expectOnlyHikeLeft(id);
  });

  it('refuses to send when B signed in just before the request', async () => {
    const { id, postId } = await sharedHike();
    setOnline(false);
    await deletePost({ hikeId: id });
    await requestSync();
    await switchTo(B);
    await expect(uploadPostDelete(db, { entityId: postId } as never)).rejects.toBeInstanceOf(
      AccountChangedError,
    );
    expect(sent(DELETE)).toEqual([]);
  });

  it("leaves the next account's feed alone when A signs out while it is saved", async () => {
    const { id } = await sharedHike();
    const deletion = deletePost({ hikeId: id });
    await switchTo(B);
    const theirs = { pages: [{ items: [{ id: 'x', hike: { id } }] }] };
    // Set before the deletion's last step, or after: neither may touch it.
    queryClient.setQueryData(FEED_QUERY_KEY, theirs);
    await deletion;
    expect(queryClient.getQueryData(FEED_QUERY_KEY)).toEqual(theirs);
  });

  it('of a hike the server refused', async () => {
    const id = await finishedHike();
    await db.runAsync('DELETE FROM outbox');
    await setSyncStatus(db, id, 'failed');
    await share(id);
    await deletePost({ hikeId: id });
    await requestSync();
    expect(await queue()).toEqual([]);
    expect(await getHike(db, id)).toMatchObject({ syncStatus: 'failed', visibility: 'private' });
    await retryHikeUpload(id);
    expect(hikes.get(id)).toMatchObject({ finished: true, visibility: 'private' });
  });

  describe('also makes the hike “Only me”', () => {
    it('before the post is deleted, so others lose sight of it even if that fails', async () => {
      const { id } = await sharedHike();
      const seenAtDelete: string[] = [];
      during = async (request) => {
        if (request === DELETE) seenAtDelete.push(hikes.get(id)!.visibility);
      };
      await deletePost({ hikeId: id });
      await requestSync();
      expect(seenAtDelete).toEqual(['private']);
    });

    it.each([
      'PUT /hikes/{id}',
      'GET /hikes/{id}/sync-status',
      'POST /hikes/{id}/points',
      'POST /hikes/{id}/finish',
    ])('of a hike that is still uploading: %s', async (stage) => {
      const id = await finishedHike();
      await share(id);
      whileSending(stage, () => deletePost({ hikeId: id }));
      await requestSync();
      expect(hikes.get(id)?.finished).toBe(true);
      expect(sent('POST /posts')).toEqual([]);
      await expectOnlyHikeLeft(id);
    });

    it('keeps a new name that was still waiting to be sent', async () => {
      const { id } = await sharedHike();
      setOnline(false);
      await editHikeFromHistory(id, { title: 'Mine', visibility: 'followers' });
      await deletePost({ hikeId: id });
      await requestSync();
      setOnline(true);
      await requestSync();
      expect(hikes.get(id)).toMatchObject(HIDE);
      await expectOnlyHikeLeft(id);
    });

    it('unless it was shared again first: the new choice wins', async () => {
      const { id } = await sharedHike();
      setOnline(false);
      await deletePost({ hikeId: id });
      const again = await createPost(db, {
        hikeId: id,
        caption: null,
        visibility: 'followers',
        photos: [],
      });
      await requestSync();
      setOnline(true);
      await requestSync();
      expect(livePost(id)).toBe(again);
      expect(hikes.get(id)?.visibility).toBe('followers');
      expect((await getHike(db, id))?.visibility).toBe('followers');
      expect(await queue()).toEqual([]);
    });

    it('also when it is shared again while “Only me” is on its way', async () => {
      const { id } = await sharedHike();
      let again = '';
      whileSending(EDIT, async () => {
        again = await share(id, 'p2');
      });
      await deletePost({ hikeId: id });
      await requestSync();
      expect(livePost(id)).toBe(again);
      expect(hikes.get(id)?.visibility).toBe('public');
      expect((await getHike(db, id))?.visibility).toBe('public');
      expect(await queue()).toEqual([]);
    });

    it('unless the hike was edited later on another phone: that version is shown here', async () => {
      const { id } = await sharedHike();
      const later = { title: 'Theirs', visibility: 'followers', clientUpdatedAt: Date.now() + 60_000 };
      Object.assign(hikes.get(id)!, later);
      await deletePost({ hikeId: id });
      await requestSync();
      expect(livePost(id)).toBeNull();
      expect(await getHike(db, id)).toMatchObject(later);
      expect(await queue()).toEqual([]);
    });

    it('of a hike shared on another phone, which is still private here', async () => {
      const id = await uploadedHike();
      Object.assign(hikes.get(id)!, { visibility: 'public', clientUpdatedAt: T0 + 5000 });
      posts.set('theirs', { owner: A, hikeId: id, deleted: false });
      await deletePost({ hikeId: id, postId: 'theirs', shownVisibility: 'public' });
      await requestSync();
      await expectOnlyHikeLeft(id);
    });
  });

  describe('the question', () => {
    const ask = async (post: Parameters<typeof confirmDeletePost>[0]) => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const facts = { onServer: true, visibility: 'public' } as const;
      // Tapping twice asks once.
      await Promise.all([confirmDeletePost(post, facts), confirmDeletePost(post, facts)]);
      expect(alert).toHaveBeenCalledTimes(1);
      const [, message, buttons] = alert.mock.calls[0];
      return { message, confirm: buttons!.find((b) => b.text === 'Delete')!.onPress! };
    };

    it('says the hike becomes “Only me”, and then it does', async () => {
      const { id } = await sharedHike();
      // Shared as public elsewhere since: what the post showed counts, not this phone's copy.
      await db.runAsync("UPDATE hikes SET visibility = 'private'");
      const { message, confirm } = await ask({ hikeId: id });
      expect(message).toContain('becomes “Only me”');
      expect(livePost(id)).not.toBeNull();
      confirm();
      while (await getPostForHike(db, id)) await new Promise((done) => setImmediate(done));
      await requestSync();
      await expectOnlyHikeLeft(id);
    });

    it("doesn't say so when the hike is not on this phone, or can't be read", async () => {
      expect((await ask({ hikeId: 'elsewhere', postId: 'p' })).message).not.toContain('Only me');
      jest.mocked(Alert.alert).mockRestore();
      jest.mocked(getDb).mockRejectedValueOnce(new Error('disk'));
      expect((await ask({ hikeId: 'other', postId: 'p' })).message).not.toContain('Only me');
    });
  });
});

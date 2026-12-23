import * as Network from 'expo-network';

import { getDb } from '@/db/database';
import { createHike, createImportedHike, getHike, setHikeStatus, setSyncStatus } from '@/db/hikes';
import { prepareDatabase } from '@/db/migrations';
import { enqueue, enqueueUnsyncedHikes } from '@/db/outbox';
import { createPost, getPost } from '@/db/posts';
import { createTestDb } from '@/db/__tests__/test-db';
import { addTrackPoints } from '@/db/track-points';
import type { Db } from '@/db/types';
import { confirmPasswordReset } from '@/features/auth/auth-api';
import { useAuthStore } from '@/features/auth/auth-store';
import { toGpx } from '@/features/gpx/gpx';

import { AccountChangedError } from '../account-guard';
import { claimHikes } from '../claim-hikes';
import { downloadHikes } from '../download-hikes';
import { uploadPhotoFile } from '../photo-files';
import { processOutbox } from '../process-outbox';
import { fetchServerStats } from '../server-stats';
import { requestSync } from '../sync';
import { INITIAL_SYNC_SNAPSHOT, useSyncStatusStore } from '../sync-status-store';
import { uploadHike } from '../upload-hike';
import { uploadPost } from '../upload-post';

/*
 * Two people share a phone. A signs out, and B may sign in, while A's hikes
 * are uploading. Nothing of A's may reach the server signed as B (it would
 * land in B's account), and A's hikes must wait untouched until A is back.
 *
 * Everything on the phone is real: SQLite, the outbox, the API client and the
 * middleware that signs requests. Only fetch is fake, and it notes who each
 * request was signed as.
 */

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
jest.mock('expo-device', () => ({ modelName: 'Pixel 9' }));
jest.mock('@/features/notifications/push-token', () => ({ forgetPushToken: async () => {} }));
jest.mock('expo-file-system', () => ({
  File: class {
    exists = true;
    delete() {}
  },
}));
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
  addNetworkStateListener: jest.fn(),
  NetworkStateType: { WIFI: 'WIFI', ETHERNET: 'ETHERNET', CELLULAR: 'CELLULAR' },
}));
jest.mock('@/db/database', () => ({ getDb: jest.fn() }));
jest.mock('../photo-files', () => ({ uploadPhotoFile: jest.fn(), deletePhotoFile: jest.fn() }));

const T0 = Date.UTC(2026, 10, 9, 6, 0, 0);

const tokens = (name: string) => ({
  accessToken: `access-${name}`,
  accessTokenExpiresAt: '2026-11-09T00:15:00.000Z',
  refreshToken: `refresh-${name}`,
  refreshTokenExpiresAt: '2026-12-09T00:00:00.000Z',
});
const signIn = (user: string, token = user) =>
  useAuthStore.getState().signIn({ ...tokens(token), user: { id: user } } as never);
const signOut = () => useAuthStore.getState().clear();
const switchToB = async () => {
  await signOut();
  await signIn('B');
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** Each request as "PUT /hikes/{id} as access-A" ("as nobody" when unsigned). */
let log: string[];
/** Runs while a request is on its way; may answer it (or fail) in the server's place. */
let during: (request: string) => Promise<Response | void>;

/** How the server answers when nothing special happens. */
function answer(request: string): Response {
  if (request === 'GET /hikes') return json({ items: [], nextCursor: null });
  if (request === 'GET /hikes/{id}/sync-status') return json({ highestContinuousSeq: null });
  if (request === 'POST /uploads/presign') {
    return json({ uploadUrl: 'https://storage.test/put', key: 'key-1', headers: {} });
  }
  return json({});
}

async function fakeFetch(input: Request | string, init?: RequestInit): Promise<Response> {
  // The API client passes a Request; the GPX import passes a URL and options.
  const url = typeof input === 'string' ? input : input.url;
  const { method, headers } = typeof input === 'string' ? init! : input;
  const path = new URL(url).pathname.replace('/api/v1', '').replace(/(hikes)\/[^/]+/, '$1/{id}');
  const signedAs = new Headers(headers).get('Authorization')?.replace('Bearer ', '') ?? 'nobody';
  const request = `${method} ${path}`;
  log.push(`${request} as ${signedAs}`);
  return (await during(request)) ?? answer(request);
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

async function freshDb(): Promise<Db> {
  const db = createTestDb();
  await prepareDatabase(db);
  jest.mocked(getDb).mockResolvedValue(db as never);
  return db;
}

async function finishedHike(db: Db, userId: string, startedAt: number): Promise<string> {
  const { id } = await createHike(db, userId, startedAt);
  await addTrackPoints(db, id, [{ recordedAt: startedAt, lat: 14.6, lng: 121 }]);
  await setHikeStatus(db, id, 'finished', startedAt + 1000);
  return id;
}

/** Two finished hikes of A's, queued for upload. */
async function twoQueuedHikes() {
  const db = await freshDb();
  const first = await finishedHike(db, 'A', T0);
  const second = await finishedHike(db, 'A', T0 + 86_400_000);
  await enqueueUnsyncedHikes(db, 'A', 0);
  return { db, first, second };
}

type QueueRow = { entity_id: string; attempts: number; last_error: string | null };
/** The whole queue, every column, to compare before and after. */
const queue = (db: Db) => db.getAllAsync<QueueRow>('SELECT * FROM outbox ORDER BY id');
const syncStatus = async (db: Db, id: string) => (await getHike(db, id))?.syncStatus;

const run = (db: Db, userId = 'A') =>
  processOutbox(
    db,
    userId,
    { hike: (d, item) => uploadHike(d, item), post: (d, item) => uploadPost(d, item) },
    () => 10,
  );

let warn: jest.SpyInstance;

beforeEach(async () => {
  jest.clearAllMocks();
  log = [];
  during = async () => {};
  globalThis.fetch = fakeFetch as unknown as typeof fetch;
  jest.mocked(uploadPhotoFile).mockResolvedValue();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'info').mockImplementation(() => {});
  useSyncStatusStore.getState().update(INITIAL_SYNC_SNAPSHOT);
  await signIn('A');
});

const HIKE_REQUESTS = [
  'PUT /hikes/{id}',
  'GET /hikes/{id}/sync-status',
  'POST /hikes/{id}/points',
  'POST /hikes/{id}/finish',
];
const asA = (requests: string[]) => requests.map((request) => `${request} as access-A`);

describe('hike uploads', () => {
  const cases = HIKE_REQUESTS.flatMap((stage, i) => [
    { stage, i, what: 'B signs in', change: switchToB },
    { stage, i, what: 'A only signs out', change: signOut },
  ]);

  it.each(cases)('stop when $what during $stage', async ({ stage, i, change }) => {
    const { db, first, second } = await twoQueuedHikes();
    const before = await queue(db);
    whileSending(stage, change);

    await run(db);

    // Nothing after the request that was already on its way, as anybody.
    expect(log).toEqual(asA(HIKE_REQUESTS.slice(0, i + 1)));
    // Only a hike the server confirmed (its finish) is done; the rest is as it was.
    const firstDone = stage === 'POST /hikes/{id}/finish';
    expect(await queue(db)).toEqual(firstDone ? before.slice(1) : before);
    expect(await syncStatus(db, first)).toBe(firstDone ? 'synced' : 'pending');
    expect(await syncStatus(db, second)).toBe('pending');
    expect(warn).not.toHaveBeenCalled();

    // A is back: what's left uploads, as A.
    await signOut();
    await signIn('A');
    log = [];
    await run(db);
    expect(log).toEqual(asA(firstDone ? HIKE_REQUESTS : [...HIKE_REQUESTS, ...HIKE_REQUESTS]));
    expect(await queue(db)).toEqual([]);
    expect(await syncStatus(db, first)).toBe('synced');
    expect(await syncStatus(db, second)).toBe('synced');
  });

  it.each([
    ['a 401', async () => json({ error: { code: 'UNAUTHORIZED', message: 'Expired' } }, 401)],
    ['a lost connection', () => Promise.reject(new TypeError('Network request failed'))],
  ])('count no failed try when %s follows the switch', async (_what, reply) => {
    const { db, first } = await twoQueuedHikes();
    const before = await queue(db);
    whileSending('POST /hikes/{id}/points', async () => {
      await switchToB();
      return reply();
    });

    await run(db);

    expect(log).toEqual(asA(HIKE_REQUESTS.slice(0, 3))); // not replayed, nobody's session refreshed
    expect(await queue(db)).toEqual(before);
    expect(await syncStatus(db, first)).toBe('pending');
    expect(useAuthStore.getState()).toMatchObject({ user: { id: 'B' }, session: tokens('B') });
  });

  it('carry on when A signs out and straight back in', async () => {
    const { db } = await twoQueuedHikes();
    whileSending('PUT /hikes/{id}', async () => {
      await signOut();
      await signIn('A', 'A-again');
    });

    expect(await run(db)).toMatchObject({ uploaded: 2, failed: 0 });
    expect(log.slice(1).every((line) => line.endsWith('as access-A-again'))).toBe(true);
    expect(await queue(db)).toEqual([]);
  });

  it('wait when a password reset elsewhere ends the session, and go after a reset here', async () => {
    const { db, first, second } = await twoQueuedHikes();
    const before = await queue(db);
    const reset = 'POST /auth/password-reset/confirm';
    during = async (request) => {
      // The other phone's reset revoked every session of A.
      if (request === 'POST /auth/refresh') return json({}, 401);
      if (request === reset) return json({ ...tokens('A-reset'), user: { id: 'A' } });
      return log.at(-1)!.endsWith('as access-A') ? json({}, 401) : undefined;
    };

    await run(db);
    expect(useAuthStore.getState().status).toBe('signedOut');
    expect(await queue(db)).toEqual(before);
    expect(await getHike(db, first)).not.toBeNull();

    log = [];
    await confirmPasswordReset({ email: 'a@example.com', code: '004217', password: 'new-pass-1' });
    expect(await run(db)).toMatchObject({ uploaded: 2, failed: 0 });
    expect(log).toEqual([
      `${reset} as nobody`,
      ...[...HIKE_REQUESTS, ...HIKE_REQUESTS].map((request) => `${request} as access-A-reset`),
    ]);
    expect(await syncStatus(db, first)).toBe('synced');
    expect(await syncStatus(db, second)).toBe('synced');
  });

  it("carry on when A's token is refreshed on the way", async () => {
    const { db } = await twoQueuedHikes();
    during = async (request) => {
      if (request === 'POST /auth/refresh') return json(tokens('A2'));
      const expired = request === 'POST /hikes/{id}/points' && log.at(-1)!.endsWith('access-A');
      return expired ? json({}, 401) : undefined;
    };

    expect(await run(db)).toMatchObject({ uploaded: 2, failed: 0 });
    expect(log.filter((line) => line.startsWith('POST /auth/refresh'))).toHaveLength(1);
    expect(await queue(db)).toEqual([]);
  });
});

describe('post uploads', () => {
  /** A's uploaded hike, shared with one photo, the post queued. */
  async function queuedPost() {
    const db = await freshDb();
    const hikeId = await finishedHike(db, 'A', T0);
    await setSyncStatus(db, hikeId, 'synced');
    const photo = { id: 'ph-1', fileUri: 'file:///ph-1.jpg', sizeBytes: 1234 };
    const postId = await createPost(
      db,
      {
        hikeId,
        caption: 'Clear skies',
        visibility: 'public',
        photos: [{ ...photo, contentType: 'image/jpeg' }],
      },
      0,
    );
    return { db, postId };
  }
  const POST_REQUESTS = ['PUT /hikes/{id}', 'POST /uploads/presign', 'POST /posts'];

  it.each([
    { stage: 'PUT /hikes/{id}', sent: 1, photos: 0 },
    { stage: 'POST /uploads/presign', sent: 2, photos: 0 },
    { stage: 'the photo itself', sent: 2, photos: 1 },
  ])('stop when B signs in during $stage', async ({ stage, sent, photos }) => {
    const { db, postId } = await queuedPost();
    const before = await queue(db);
    if (photos) jest.mocked(uploadPhotoFile).mockImplementationOnce(switchToB);
    else whileSending(stage, switchToB);

    await run(db);

    expect(log).toEqual(asA(POST_REQUESTS.slice(0, sent)));
    expect(uploadPhotoFile).toHaveBeenCalledTimes(photos);
    expect(await queue(db)).toEqual(before);
    expect((await getPost(db, postId))?.syncStatus).toBe('pending');

    await signOut();
    await signIn('A');
    await run(db);
    expect(log.at(-1)).toBe('POST /posts as access-A');
    expect(uploadPhotoFile).toHaveBeenCalledTimes(1); // an uploaded photo isn't sent again
    expect(await queue(db)).toEqual([]);
    expect((await getPost(db, postId))?.syncStatus).toBe('synced');
  });
});

describe('GPX import uploads', () => {
  const IMPORT = 'PUT /hikes/{id}/import';

  async function queuedImport() {
    const db = await freshDb();
    await createImportedHike(db, {
      id: 'imported-1',
      userId: 'A',
      title: 'Mt. Pulag',
      startedAt: T0,
      endedAt: T0 + 1000,
      fileUri: 'file:///imported-1.gpx',
      stats: { distanceM: 0, elevationGainM: 0, movingTimeS: 0 },
      points: [{ recordedAt: T0, lat: 16.5, lng: 120.5, altitudeM: null }],
    });
    await db.runAsync('DELETE FROM outbox');
    await enqueue(db, 'hike', 'imported-1', 0);
    return db;
  }

  it('send nothing when B signed in just before the request', async () => {
    const db = await queuedImport();
    await switchToB();

    await expect(
      uploadHike(db, { kind: 'hike', entityId: 'imported-1' } as never),
    ).rejects.toBeInstanceOf(AccountChangedError);

    expect(log).toEqual([]);
    expect(await syncStatus(db, 'imported-1')).toBe('pending');
  });

  it.each([
    { when: 'the request', stage: IMPORT, sent: [`${IMPORT} as access-A`] },
    {
      when: 'the refresh after a 401',
      stage: 'POST /auth/refresh',
      sent: [`${IMPORT} as access-A`, 'POST /auth/refresh as nobody'],
    },
  ])('are not sent again as B when the switch is during $when', async ({ stage, sent }) => {
    const db = await queuedImport();
    const before = await queue(db);
    during = async (request) => {
      if (request === stage) await switchToB();
      return request === IMPORT ? json({}, 401) : json(tokens('A2'));
    };

    await run(db);

    expect(log).toEqual(sent);
    expect(await queue(db)).toEqual(before);
    expect(await syncStatus(db, 'imported-1')).toBe('pending');
  });

  it("still go after a refresh of A's own session", async () => {
    const db = await queuedImport();
    during = async (request) => {
      if (request === 'POST /auth/refresh') return json(tokens('A2'));
      return log.at(-1)!.endsWith('access-A') ? json({}, 401) : undefined;
    };

    await run(db);

    expect(log.at(-1)).toBe(`${IMPORT} as access-A2`);
    expect(await syncStatus(db, 'imported-1')).toBe('synced');
  });
});

describe('downloads', () => {
  const serverHike = (id: string) => ({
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
  const gpx = () =>
    new Response(toGpx({ points: [{ recordedAt: T0, lat: 16.5, lng: 120.5 }] }), {
      headers: { 'Content-Type': 'application/gpx+xml' },
    });

  it.each([
    { stage: 'GET /hikes', sent: 1 },
    { stage: 'GET /hikes/{id}/gpx', sent: 2 },
  ])("save nothing when B signs in during $stage", async ({ stage, sent }) => {
    const db = await freshDb();
    during = async (request) => {
      if (request === stage && log.length === sent) await switchToB();
      if (request === 'GET /hikes/{id}/gpx') return gpx();
      // Whoever asks gets their own hikes, in two pages.
      const owner = log.at(-1)!.slice(-1);
      const page = log.filter((line) => line.startsWith('GET /hikes as')).length;
      const nextCursor = stage === 'GET /hikes' && page === 1 ? 'page-2' : null;
      return json({ items: [serverHike(`${owner}-${page}`)], nextCursor });
    };

    await expect(downloadHikes(db, 'A')).rejects.toBeInstanceOf(AccountChangedError);

    expect(log).toEqual(asA(['GET /hikes', 'GET /hikes/{id}/gpx'].slice(0, sent)));
    expect(await db.getAllAsync('SELECT id, user_id FROM hikes')).toEqual([]);
  });

  it('leave final numbers and older hikes alone too', async () => {
    const db = await freshDb();
    for (const startedAt of [T0, T0 + 86_400_000]) {
      await setSyncStatus(db, await finishedHike(db, 'A', startedAt), 'synced');
    }
    whileSending('GET /hikes/{id}', async () => {
      await switchToB();
      return json({ status: 'processed', distanceM: 5, movingTimeS: 5, elevationGainM: 5 });
    });
    await expect(fetchServerStats(db, 'A')).rejects.toBeInstanceOf(AccountChangedError);

    // Hikes from before owners were recorded.
    await signIn('A');
    await db.runAsync('UPDATE hikes SET user_id = NULL');
    whileSending('GET /hikes/{id}', async () => {
      await switchToB();
      return json({ userId: 'A' });
    });
    await expect(claimHikes(db, 'A')).rejects.toBeInstanceOf(AccountChangedError);

    expect(log).toEqual(asA(['GET /hikes/{id}', 'GET /hikes/{id}'])); // one each
    expect(
      await db.getAllAsync("SELECT id FROM hikes WHERE user_id IS NOT NULL OR stats_source = 'server'"),
    ).toEqual([]);
  });
});

describe('requestSync', () => {
  it("runs for B straight after A's run is cut short", async () => {
    const { db, first, second } = await twoQueuedHikes();
    const ofB = await finishedHike(db, 'B', T0);
    await enqueueUnsyncedHikes(db, 'B', 0);
    const ofA = (await queue(db)).slice(0, 2);
    whileSending('POST /hikes/{id}/points', async () => {
      await switchToB();
      void requestSync(); // B's startSync, while A's run is still going
    });

    await requestSync();

    const asB = log.findIndex((line) => line.endsWith('as access-B'));
    expect(log.slice(0, asB).every((line) => line.endsWith('as access-A'))).toBe(true);
    expect(log.slice(asB).every((line) => line.endsWith('as access-B'))).toBe(true);
    // B's own hike went up, once; A's still wait, untouched.
    expect(log.filter((line) => line === 'PUT /hikes/{id} as access-B')).toHaveLength(1);
    expect(await syncStatus(db, ofB)).toBe('synced');
    expect(await queue(db)).toEqual(ofA);
    expect(await syncStatus(db, first)).toBe('pending');
    expect(await syncStatus(db, second)).toBe('pending');
    expect(useSyncStatusStore.getState()).toMatchObject({ waiting: 0, syncing: false });
    expect(warn).not.toHaveBeenCalled();
  });

  it('just stops when nobody signs in, and works again for A', async () => {
    const { db } = await twoQueuedHikes();
    const before = await queue(db);
    whileSending('PUT /hikes/{id}', signOut);

    await requestSync();

    expect(log.at(-1)).toBe('PUT /hikes/{id} as access-A');
    expect(await queue(db)).toEqual(before);
    expect(useSyncStatusStore.getState().syncing).toBe(false);
    expect(warn).not.toHaveBeenCalled();

    await signIn('A');
    await requestSync();
    expect(await queue(db)).toEqual([]);
    expect(Network.getNetworkStateAsync).toHaveBeenCalledTimes(2);
  });

  it('asks again for past hikes when A comes back after a cut-short download', async () => {
    await freshDb();
    // A new account, since an earlier test may have finished A's download.
    await signIn('C');
    whileSending('GET /hikes', async () => {
      await switchToB();
      return json({ items: [], nextCursor: 'page-2' });
    });
    await requestSync();
    expect(log).toEqual(['GET /hikes as access-C']);

    await signIn('C');
    await requestSync();
    expect(log).toEqual(['GET /hikes as access-C', 'GET /hikes as access-C']);
  });
});

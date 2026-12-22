import { MutationObserver, QueryObserver } from '@tanstack/react-query';

import { api } from '@/api/client';
import { queryClient } from '@/api/query-client';
import { checkBadgeNews } from '@/features/achievements/badge-news-check';
import { useBadgeNewsStore } from '@/features/achievements/badge-news-store';
import { FEED_QUERY_KEY, useToggleLike as likeOptions } from '@/features/feed/feed-api';
import { useToggleFollow as followOptions } from '@/features/people/people-api';
import {
  PRIVACY_ZONES_KEY,
  useRemoveZone as removeZoneOptions,
} from '@/features/privacy-zones/privacy-zones-api';
import { INITIAL_SYNC_SNAPSHOT, useSyncStatusStore } from '@/sync/sync-status-store';
import { useLiveTrackStore } from '@/tracking/live-track-store';
import { useRecorderStore } from '@/tracking/recorder-store';

import { signOut } from '../auth-api';
import { useAuthStore } from '../auth-store';
import { watchSessionEnd } from '../session-end';

/*
 * What the app holds in memory about A must be gone the moment A's session
 * ends, however it ends. The stores, the query cache, the API client and its
 * middleware are real; fetch and the phone's own parts are stand-ins.
 */

jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 0,
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
jest.mock('expo-device', () => ({ modelName: 'Pixel 9' }));
jest.mock('@/db/database', () => ({ getDb: jest.fn() }));
jest.mock('@/sync/sync', () => ({ requestSync: jest.fn() }));
jest.mock('@/tracking/location-task', () => ({}));
jest.mock('@/features/notifications/push-token', () => ({ forgetPushToken: async () => {} }));
// No screens here: the hooks hand back their options, to run without React.
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useMutation: (options: unknown) => options,
}));

const result = (id: string, n = 1) => ({
  accessToken: `access-${id}-${n}`,
  accessTokenExpiresAt: '2026-11-08T00:15:00.000Z',
  refreshToken: `refresh-${id}-${n}`,
  refreshTokenExpiresAt: '2026-12-08T00:00:00.000Z',
  user: { id, displayName: id } as never,
});
const signIn = (id: string) => useAuthStore.getState().signIn(result(id));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const expired = () => json(401, { error: { code: 'UNAUTHORIZED', message: 'Expired' } });
/** How the server answers; the refresh is rejected unless a test says otherwise. */
let answer: (path: string) => Response | Promise<Response>;

const NEWS = { notificationId: 'n1', kind: 'badge', code: 'hikes_1', title: 'First Steps' } as never;
const FEED = {
  pages: [{ items: [{ id: 'post-1', likeCount: 1, likedByMe: false }], nextCursor: null }],
  pageParams: [null],
};

/** Everything about A that the app can have in memory. */
function fillMemory() {
  useRecorderStore.setState({ status: 'finished', hikeId: 'hike-A', startedAt: 1, endedAt: 2 });
  useLiveTrackStore.setState({ path: [{ lat: 14.6, lng: 121 }] as never, accuracyM: 4 });
  queryClient.setQueryData(FEED_QUERY_KEY, FEED);
  useBadgeNewsStore.getState().add([NEWS]);
  useSyncStatusStore.getState().update({
    waiting: 2,
    backingOff: 1,
    failed: 1,
    syncing: true,
    online: true,
    unmetered: true,
    uploadProgress: { hikeId: 'hike-A', sent: 1, total: 2 },
    lastUploadAt: 5,
    serverStatsAt: 6,
  });
}

function expectForgotten() {
  expect(useRecorderStore.getState()).toMatchObject({ status: 'idle', hikeId: null, endedAt: null });
  expect(useLiveTrackStore.getState()).toMatchObject({ path: [], accuracyM: null });
  expect(queryClient.getQueryCache().getAll()).toEqual([]);
  expect(useBadgeNewsStore.getState()).toMatchObject({ waiting: [], open: null, seen: {} });
  // What describes the phone stays.
  expect(useSyncStatusStore.getState()).toMatchObject({
    ...INITIAL_SYNC_SNAPSHOT,
    online: true,
    unmetered: true,
  });
}

function expectKept() {
  expect(useRecorderStore.getState()).toMatchObject({ status: 'finished', hikeId: 'hike-A' });
  expect(useLiveTrackStore.getState().path).toHaveLength(1);
  expect(queryClient.getQueryData(FEED_QUERY_KEY)).toEqual(FEED);
  expect(useBadgeNewsStore.getState().waiting).toHaveLength(1);
  expect(useSyncStatusStore.getState()).toMatchObject({ waiting: 2, lastUploadAt: 5 });
}

let stopWatching: () => void;

// Finished requests are otherwise kept for minutes, on timers that hold Jest open.
beforeAll(() =>
  queryClient.setDefaultOptions({ queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } }),
);

beforeEach(() => {
  useAuthStore.setState({ status: 'loading', user: null, session: null });
  stopWatching = watchSessionEnd();
  answer = expired;
  globalThis.fetch = jest.fn(async (request: Request) =>
    answer(new URL(request.url).pathname.replace('/api/v1', '')),
  ) as never;
});

afterEach(() => {
  stopWatching();
  queryClient.clear();
  useBadgeNewsStore.getState().reset();
});

describe('forgets what is in memory', () => {
  beforeEach(async () => {
    await signIn('A');
    fillMemory();
  });

  it('when the server rejects the login while the app is in use', async () => {
    await api.GET('/api/v1/me'); // 401, and so is the refresh
    expect(useAuthStore.getState().status).toBe('signedOut');
    expectForgotten();
  });

  it('on Sign out', async () => {
    await signOut();
    expectForgotten();
  });

  it('when another account takes its place directly', async () => {
    await signIn('B');
    expectForgotten();
  });

  it('before anything else hears that the user changed', async () => {
    let seen: unknown = 'not called';
    const unsubscribe = useAuthStore.subscribe(() => {
      seen = queryClient.getQueryData(FEED_QUERY_KEY);
    });
    await useAuthStore.getState().clear();
    unsubscribe();
    expect(seen).toBeUndefined();
  });

  it('also while a screen still shows a query, and drops an answer still on its way', async () => {
    let arrive!: (value: string) => void;
    const options = {
      queryKey: ['slow'],
      queryFn: () => new Promise<string>((resolve) => (arrive = resolve)),
    };
    const unsubscribe = new QueryObserver(queryClient, options).subscribe(() => {});
    await useAuthStore.getState().clear();
    arrive("A's data");
    await new Promise((resolve) => setImmediate(resolve));

    expect(queryClient.getQueryData(['slow'])).toBeUndefined();
    unsubscribe();
  });
});

describe('keeps it', () => {
  it('when the app opens and finds who is signed in', async () => {
    fillMemory();
    await signIn('A');
    expectKept();
  });

  it('when the same user gets new tokens, new details or signs in again', async () => {
    await signIn('A');
    fillMemory();
    const auth = useAuthStore.getState();

    const { user: _, ...tokens } = result('A', 2);
    expect(await auth.setTokens('refresh-A-1', tokens)).toBe(true);
    expectKept();
    expect(await auth.setUser({ id: 'A', displayName: 'New name' } as never)).toBe(true);
    expectKept();
    await signIn('A');
    expectKept();
  });
});

describe('a request that ends after its session', () => {
  beforeEach(() => signIn('A'));

  const like = () =>
    new MutationObserver(queryClient, likeOptions() as never).mutate({
      postId: 'post-1',
      like: true,
    } as never);

  it("doesn't put the old feed back when a like is what ended the session", async () => {
    queryClient.setQueryData(FEED_QUERY_KEY, FEED);
    await expect(like()).rejects.toThrow();
    expect(useAuthStore.getState().status).toBe('signedOut');
    expect(queryClient.getQueryData(FEED_QUERY_KEY)).toBeUndefined();
  });

  it('still takes a failed like back while the person is signed in', async () => {
    queryClient.setQueryData(FEED_QUERY_KEY, FEED);
    answer = () => json(500, { error: { code: 'INTERNAL', message: 'Oops' } });
    await expect(like()).rejects.toThrow();
    expect(queryClient.getQueryData(FEED_QUERY_KEY)).toEqual(FEED);
  });

  it("doesn't put an old profile back when a follow is what ended the session", async () => {
    queryClient.setQueryData(['profile', 'C'], { id: 'C', isFollowing: false, followerCount: 1 });
    await expect(
      new MutationObserver(queryClient, followOptions() as never).mutate({
        userId: 'C',
        follow: true,
      } as never),
    ).rejects.toThrow();
    expect(queryClient.getQueryData(['profile', 'C'])).toBeUndefined();
  });

  it("leaves the next account's privacy zones alone", async () => {
    const zones = [{ id: 'zone-1', label: 'Home' }];
    answer = async () => {
      await signIn('B');
      queryClient.setQueryData(PRIVACY_ZONES_KEY, zones);
      return new Response(null, { status: 204 });
    };
    await new MutationObserver(queryClient, removeZoneOptions() as never).mutate('zone-1' as never);
    expect(queryClient.getQueryData(PRIVACY_ZONES_KEY)).toEqual(zones);
  });

  it("doesn't announce the last account's badge to the next", async () => {
    answer = async () => {
      await signIn('B');
      return json(200, {
        items: [
          {
            id: 'n1',
            type: 'achievement_unlocked',
            title: 'Badge unlocked: First Steps',
            body: 'Finish your first hike.',
            data: { code: 'hikes_1' },
            readAt: null,
            createdAt: '2026-11-11T07:00:10.000Z',
          },
        ],
        nextCursor: null,
        unreadCount: 1,
      });
    };
    await checkBadgeNews();
    expect(useBadgeNewsStore.getState().waiting).toEqual([]);
  });
});

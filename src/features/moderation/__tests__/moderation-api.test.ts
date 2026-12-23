import { QueryObserver } from '@tanstack/react-query';

import { api } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryClient } from '@/api/query-client';
import { useAuthStore } from '@/features/auth/auth-store';

import { BLOCKED_PEOPLE_KEY, blockPerson, sendReport, unblockPerson } from '../moderation-api';

jest.mock('@/api/client', () => ({
  api: { PUT: jest.fn(), DELETE: jest.fn(), POST: jest.fn() },
}));
jest.mock('expo-secure-store', () => ({}));

const { PUT, DELETE, POST } = jest.mocked(api);
const reply = (status: number, code?: string) =>
  ({
    error: code && { error: { code, message: code } },
    response: new Response(null, { status }),
  }) as never;
const signIn = (id: string) =>
  useAuthStore.setState({ status: 'signedIn', user: { id } as never, session: null });

const pages = (...items: unknown[]) => ({
  pages: [{ items, nextCursor: null }],
  pageParams: [null],
});
const post = (id: string, by: string) => ({ id, author: { id: by }, commentCount: 3 });
const comment = (id: string, by: string) => ({ id, author: { id: by } });

/** Everything loaded that can show "bad" (the one to block), "me" and "pal". */
function load() {
  queryClient.setQueryData(['feed'], pages(post('p-bad', 'bad'), post('p-pal', 'pal')));
  queryClient.setQueryData(['user-posts', 'pal'], pages(post('p-pal', 'pal')));
  queryClient.setQueryData(['user-posts', 'bad'], pages(post('p-bad', 'bad')));
  queryClient.setQueryData(
    ['comments', 'p-pal'],
    pages(comment('c1', 'bad'), comment('c2', 'me'), comment('c3', 'bad')),
  );
  queryClient.setQueryData(['profile', 'me'], { id: 'me', followingCount: 2 });
  queryClient.setQueryData(['profile', 'bad'], { id: 'bad' });
  queryClient.setQueryData(['follows', 'following', 'me'], pages({ id: 'bad' }, { id: 'pal' }));
  queryClient.setQueryData(['follows', 'followers', 'bad'], pages({ id: 'me' }));
  queryClient.setQueryData(['user-search', 'ba'], [{ id: 'bad' }, { id: 'pal' }]);
  queryClient.setQueryData(BLOCKED_PEOPLE_KEY, pages({ id: 'old' }));
  queryClient.setQueryData(['privacy-zones'], ['home']);
}

type Loaded = { pages: { items: { id: string; commentCount?: number }[] }[] };
const ids = (...key: string[]) =>
  queryClient.getQueryData<Loaded>(key)?.pages.flatMap((page) => page.items.map((i) => i.id));
const invalidated = (...key: string[]) => queryClient.getQueryState(key)?.isInvalidated;

// No clean-up timers, which would keep the test run open.
beforeAll(() =>
  queryClient.setDefaultOptions({ queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } }),
);
beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  signIn('me');
  load();
});
afterEach(() => queryClient.clear());

describe('blockPerson', () => {
  it('takes them out of everything that is loaded, at once', async () => {
    PUT.mockResolvedValue(reply(204));
    expect(await blockPerson('bad')).toBe(true);
    expect(PUT).toHaveBeenCalledWith('/api/v1/users/{id}/block', {
      params: { path: { id: 'bad' } },
    });
    expect(ids('feed')).toEqual(['p-pal']);
    expect(ids('comments', 'p-pal')).toEqual(['c2']);
    expect(ids('follows', 'following', 'me')).toEqual(['pal']);
    expect(queryClient.getQueryData(['user-search', 'ba'])).toEqual([{ id: 'pal' }]);
    // Their own pages are emptied.
    expect(queryClient.getQueryData(['profile', 'bad'])).toBeUndefined();
    expect(ids('user-posts', 'bad')).toBeUndefined();
    expect(ids('follows', 'followers', 'bad')).toBeUndefined();
  });

  it('counts their comments off the post, in every list', async () => {
    PUT.mockResolvedValue(reply(204));
    await blockPerson('bad');
    for (const key of [['feed'], ['user-posts', 'pal']]) {
      expect(queryClient.getQueryData<Loaded>(key)?.pages[0].items[0].commentCount).toBe(1);
    }
  });

  it('asks for the rest again, and only for what shows people', async () => {
    PUT.mockResolvedValue(reply(204));
    await blockPerson('bad');
    expect(invalidated('feed')).toBe(true);
    expect(invalidated('user-posts', 'pal')).toBe(true);
    expect(invalidated('comments', 'p-pal')).toBe(true);
    expect(invalidated('profile', 'me')).toBe(true);
    expect(invalidated('follows', 'following', 'me')).toBe(true);
    expect(invalidated('user-search', 'ba')).toBe(true);
    expect(invalidated(...BLOCKED_PEOPLE_KEY)).toBe(true);
    expect(invalidated('privacy-zones')).toBe(false);
  });

  it('does not let a list that was on its way bring them back', async () => {
    let arrive = (_: unknown) => {};
    void queryClient
      .fetchQuery({ queryKey: ['feed'], queryFn: () => new Promise((r) => (arrive = r)) })
      .catch(() => {});
    PUT.mockResolvedValue(reply(204));
    await blockPerson('bad');
    arrive(pages(post('p-bad', 'bad')));
    await new Promise((r) => setTimeout(r, 0));
    expect(ids('feed')).toEqual(['p-pal']);
  });

  it('empties a page of theirs that is still open, which then asks again', async () => {
    const queryFn = jest.fn(() => new Promise(() => {}));
    const observer = new QueryObserver(queryClient, {
      queryKey: ['profile', 'bad'],
      queryFn,
      staleTime: Infinity,
    });
    const stop = observer.subscribe(() => {});
    PUT.mockResolvedValue(reply(204));
    await blockPerson('bad');
    expect(observer.getCurrentResult().data).toBeUndefined();
    expect(queryFn).toHaveBeenCalledTimes(1);
    stop();
  });

  it.each([
    ['a 500', () => Promise.resolve(reply(500)), false],
    ['no signal', () => Promise.reject(new TypeError('Network request failed')), false],
    ['someone who is gone', () => Promise.resolve(reply(404, 'USER_NOT_FOUND')), true],
  ])('changes nothing after %s', async (_what, answer, reloads) => {
    PUT.mockImplementation(answer);
    await expect(blockPerson('bad')).rejects.toThrow();
    expect(ids('feed')).toEqual(['p-bad', 'p-pal']);
    expect(invalidated('feed')).toBe(reloads);
    expect(invalidated('profile', 'bad')).toBe(reloads);
  });

  it.each([
    [204, undefined],
    [404, 'USER_NOT_FOUND'],
  ])("leaves the next account's lists alone when a %s comes late", async (status, code) => {
    PUT.mockImplementation(async () => {
      signIn('someone else');
      return reply(status, code);
    });
    const done = blockPerson('bad');
    if (code) await expect(done).rejects.toThrow();
    else expect(await done).toBe(false);
    expect(ids('feed')).toEqual(['p-bad', 'p-pal']);
    expect(invalidated('feed')).toBe(false);
  });

  it("does not stop what the next account is loading when the answer comes late", async () => {
    let arrive = (_: unknown) => {};
    let loading: Promise<unknown> = Promise.resolve();
    PUT.mockImplementation(async () => {
      signIn('someone else');
      loading = queryClient.fetchQuery({
        queryKey: ['feed'],
        queryFn: () => new Promise((r) => (arrive = r)),
      });
      return reply(204);
    });
    await blockPerson('bad');
    arrive(pages(post('p-new', 'pal')));
    await loading;
    expect(ids('feed')).toEqual(['p-new']);
  });
});

describe('unblockPerson', () => {
  it('takes them off the list, and loads the feed and people again', async () => {
    DELETE.mockResolvedValue(reply(204));
    expect(await unblockPerson('old')).toBe(true);
    expect(DELETE).toHaveBeenCalledWith('/api/v1/users/{id}/block', {
      params: { path: { id: 'old' } },
    });
    expect(ids(...BLOCKED_PEOPLE_KEY)).toEqual([]);
    expect(invalidated('feed')).toBe(true);
    expect(invalidated('user-search', 'ba')).toBe(true);
    expect(invalidated('profile', 'me')).toBe(true);
  });

  it('keeps them on the list when it fails', async () => {
    DELETE.mockResolvedValue(reply(500));
    await expect(unblockPerson('old')).rejects.toBeInstanceOf(ApiError);
    expect(ids(...BLOCKED_PEOPLE_KEY)).toEqual(['old']);
  });

  it("leaves the next account's list alone when the answer comes late", async () => {
    DELETE.mockImplementation(async () => {
      signIn('someone else');
      return reply(204);
    });
    expect(await unblockPerson('old')).toBe(false);
    expect(ids(...BLOCKED_PEOPLE_KEY)).toEqual(['old']);
    expect(invalidated('feed')).toBe(false);
  });
});

describe('sendReport', () => {
  const target = { kind: 'post', id: 'p-bad', person: { id: 'bad', name: 'Bad' } } as const;

  it('sends what was chosen and changes nothing on screen', async () => {
    POST.mockResolvedValue(reply(204));
    await sendReport(target, 'harassment', ' rude ');
    expect(POST).toHaveBeenCalledWith('/api/v1/reports', {
      body: { kind: 'post', targetId: 'p-bad', reason: 'harassment', note: 'rude' },
    });
    expect(ids('feed')).toEqual(['p-bad', 'p-pal']);
    expect(invalidated('feed')).toBe(false);
  });

  it('loads the lists again when the post is gone', async () => {
    POST.mockResolvedValue(reply(404, 'POST_NOT_FOUND'));
    await expect(sendReport(target, 'spam', '')).rejects.toThrow();
    expect(invalidated('feed')).toBe(true);
  });

  it('fails, and changes nothing, after any other refusal', async () => {
    POST.mockResolvedValue(reply(429, 'TOO_MANY_REQUESTS'));
    await expect(sendReport(target, 'spam', '')).rejects.toThrow();
    expect(invalidated('feed')).toBe(false);
  });
});

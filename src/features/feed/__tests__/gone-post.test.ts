import { MutationObserver } from '@tanstack/react-query';

import { api } from '@/api/client';
import { queryClient } from '@/api/query-client';
import { useAuthStore } from '@/features/auth/auth-store';

import {
  FEED_QUERY_KEY,
  useAddComment as commentOptions,
  useToggleLike as likeOptions,
} from '../feed-api';

/*
 * Liking or commenting on a post that is gone (deleted, or its author blocked
 * you), and answers that come after someone else signed in.
 */

jest.mock('@/api/client', () => ({ api: { PUT: jest.fn(), POST: jest.fn() } }));
jest.mock('expo-secure-store', () => ({}));
// No screens here: the hooks hand back their options, to run without React.
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useMutation: (options: unknown) => options,
}));

const { PUT, POST } = jest.mocked(api);
const refuse = (status: number, code: string) =>
  ({ error: { error: { code, message: code } }, response: new Response(null, { status }) }) as never;
const accept = (data: unknown) => ({ data, response: new Response(null, { status: 200 }) }) as never;
const signIn = (id: string) =>
  useAuthStore.setState({ status: 'signedIn', user: { id } as never, session: null });

type Feed = { pages: { items: { likedByMe: boolean; commentCount: number }[] }[] };
const load = () =>
  queryClient.setQueryData(FEED_QUERY_KEY, {
    pages: [{ items: [{ id: 'p1', likedByMe: false, likeCount: 1, commentCount: 1 }] }],
  });
const shown = () => queryClient.getQueryData<Feed>(FEED_QUERY_KEY)!.pages[0].items[0];
const reloads = () => queryClient.getQueryState(FEED_QUERY_KEY)?.isInvalidated;

const like = () =>
  new MutationObserver(queryClient, likeOptions() as never).mutate({
    postId: 'p1',
    like: true,
  } as never);
const comment = () =>
  new MutationObserver(queryClient, commentOptions('p1') as never).mutate({
    id: 'c1',
    body: 'Hi',
  } as never);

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

it.each([
  ['POST_NOT_FOUND', 404, true],
  ['INTERNAL', 500, false],
])('puts the heart back after %s, and reloads only if the post is gone', async (code, status, again) => {
  PUT.mockResolvedValue(refuse(status, code));
  await expect(like()).rejects.toThrow();
  expect(shown().likedByMe).toBe(false);
  expect(reloads()).toBe(again);
});

it.each([
  ['POST_NOT_FOUND', 404, true],
  ['INTERNAL', 500, false],
])('counts no comment after %s, and reloads only if the post is gone', async (code, status, again) => {
  POST.mockResolvedValue(refuse(status, code));
  await expect(comment()).rejects.toThrow();
  expect(shown().commentCount).toBe(1);
  expect(reloads()).toBe(again);
});

it('counts a comment that was added', async () => {
  POST.mockResolvedValue(accept({ id: 'c1' }));
  await comment();
  expect(shown().commentCount).toBe(2);
});

it("leaves the next account's feed alone when the answer comes late", async () => {
  POST.mockImplementationOnce(async () => {
    signIn('someone else');
    return accept({ id: 'c1' });
  });
  await comment();
  signIn('me');
  POST.mockImplementationOnce(async () => {
    signIn('someone else');
    return refuse(404, 'POST_NOT_FOUND');
  });
  await expect(comment()).rejects.toThrow();
  expect(shown().commentCount).toBe(1);
  expect(reloads()).toBe(false);
});

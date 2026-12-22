import { MutationObserver } from '@tanstack/react-query';

import { api } from '@/api/client';
import { queryClient } from '@/api/query-client';
import { useAuthStore } from '@/features/auth/auth-store';

import { deleteCommentMutation, FEED_QUERY_KEY, userPostsKey } from '../feed-api';

jest.mock('@/api/client', () => ({ api: { DELETE: jest.fn() } }));
jest.mock('expo-secure-store', () => ({}));

const send = jest.mocked(api.DELETE);
const reply = (status: number, code?: string) =>
  ({
    error: code && { error: { code, message: code } },
    response: new Response(null, { status }),
  }) as never;
const signIn = (id: string) =>
  useAuthStore.setState({ status: 'signedIn', user: { id } as never, session: null });

const COMMENTS = ['comments', 'p1'];
const LISTS = [FEED_QUERY_KEY, userPostsKey('me')];
const load = (count = 2) => {
  for (const key of LISTS) {
    queryClient.setQueryData(key, { pages: [{ items: [{ id: 'p1', commentCount: count }] }] });
  }
  queryClient.setQueryData(COMMENTS, { pages: [{ items: [{ id: 'c1' }, { id: 'c2' }] }] });
};
type Loaded = { pages: { items: { id: string; commentCount: number }[] }[] };
const items = (key: readonly string[]) => queryClient.getQueryData<Loaded>(key)!.pages[0].items;
const counts = () => LISTS.map((key) => items(key)[0].commentCount);
const comments = () => items(COMMENTS).map((c) => c.id);
const remove = (id: string) =>
  new MutationObserver(queryClient, deleteCommentMutation('p1')).mutate(id);

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  signIn('me');
  load();
});
afterEach(() => queryClient.clear());

it('takes the comment off the list and one off the count, everywhere', async () => {
  send.mockResolvedValue(reply(204));
  await remove('c1');
  expect(send).toHaveBeenCalledWith('/api/v1/comments/{id}', { params: { path: { id: 'c1' } } });
  expect(comments()).toEqual(['c2']);
  expect(counts()).toEqual([1, 1]);
  expect(queryClient.getQueryState(COMMENTS)?.isInvalidated).toBe(true);
});

it('counts it once, however often it is deleted, and never below 0', async () => {
  send.mockResolvedValue(reply(204));
  await Promise.all([remove('c1'), remove('c1')]);
  expect(counts()).toEqual([1, 1]);
  load(0);
  await remove('c1');
  expect(counts()).toEqual([0, 0]);
});

it('treats a comment that is already gone as deleted, and asks for the real count', async () => {
  send.mockResolvedValue(reply(404, 'COMMENT_NOT_FOUND'));
  await remove('c1');
  expect(comments()).toEqual(['c2']);
  expect(counts()).toEqual([1, 1]);
  expect(LISTS.map((key) => queryClient.getQueryState(key)?.isInvalidated)).toEqual([true, true]);
});

it.each([
  ['a 404 that is not about the comment', () => Promise.resolve(reply(404))],
  ['a 500', () => Promise.resolve(reply(500))],
  ['no signal', () => Promise.reject(new TypeError('Network request failed'))],
])('keeps the comment after %s', async (_what, answer) => {
  send.mockImplementation(answer);
  await expect(remove('c1')).rejects.toThrow();
  expect(comments()).toEqual(['c1', 'c2']);
  expect(counts()).toEqual([2, 2]);
});

it("leaves the next account's lists alone when the answer comes late", async () => {
  send.mockImplementation(async () => {
    signIn('someone else');
    load(7);
    return reply(204);
  });
  await remove('c1');
  expect(comments()).toEqual(['c1', 'c2']);
  expect(counts()).toEqual([7, 7]);
  expect(queryClient.getQueryState(COMMENTS)?.isInvalidated).toBe(false);
});

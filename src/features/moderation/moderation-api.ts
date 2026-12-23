import { type InfiniteData, type QueryKey, useInfiniteQuery } from '@tanstack/react-query';

import { api } from '@/api/client';
import { goneMessage, toApiError } from '@/api/errors';
import { queryClient } from '@/api/query-client';
import type { components } from '@/api/schema';
import { requireSignedInUserId, signedInUserId } from '@/features/auth/auth-store';
import { commentsKey, POST_LISTS } from '@/features/feed/feed-api';
import {
  type Comments,
  countCommentsBy,
  type Feed,
  withFewerComments,
  withoutCommentsBy,
  withoutPostsBy,
} from '@/features/feed/feed-cache';
import { PEOPLE_LISTS } from '@/features/people/people-api';
import { type PeopleData, withoutPerson } from '@/features/people/people-cache';

import { type ModerationTarget, reportBody, type ReportReason } from './moderation-rules';

type BlockPage = components['schemas']['BlockListDto'];
export type BlockedPerson = BlockPage['items'][number];

export const BLOCKED_PEOPLE_KEY = ['blocked-people'] as const;

/** Everything in memory that shows other people: posts, comments, profiles, lists of people. */
const SHOWS_PEOPLE = new Set<unknown>(['feed', 'user-posts', 'comments', 'profile', 'follows', 'user-search']);
const showsPeople = (key: QueryKey) => SHOWS_PEOPLE.has(key[0]);

/** What was loaded for this one person's own pages: their profile, posts and follow lists. */
const isAbout = (key: QueryKey, userId: string) =>
  (key[0] === 'profile' && key[1] === userId) ||
  (key[0] === 'user-posts' && key[1] === userId) ||
  (key[0] === 'follows' && key[2] === userId);

/** Asks again for what is on screen; the rest loads fresh when it's next opened. */
function reloadPeople(): void {
  void queryClient.invalidateQueries({ predicate: (query) => showsPeople(query.queryKey) });
}

/**
 * Takes a person out of everything in memory at once, so nothing of theirs
 * stays on screen (or comes back offline) until the lists have loaded again.
 */
function forgetPerson(userId: string): void {
  for (const [key, comments] of queryClient.getQueriesData<Comments>({ queryKey: ['comments'] })) {
    const theirs = countCommentsBy(comments, userId);
    if (!comments || theirs === 0) continue;
    const postId = key[1] as string;
    queryClient.setQueryData(commentsKey(postId), withoutCommentsBy(comments, userId));
    queryClient.setQueriesData<Feed>(POST_LISTS, (feed) =>
      feed ? withFewerComments(feed, postId, theirs) : feed,
    );
  }
  queryClient.setQueriesData<Feed>(POST_LISTS, (feed) =>
    feed ? withoutPostsBy(feed, userId) : feed,
  );
  queryClient.setQueriesData<PeopleData>(PEOPLE_LISTS, (people) =>
    people ? withoutPerson(people, userId) : people,
  );
  // Reset, not removed: a page of theirs still open further back empties
  // now, asks again, and then says the profile isn't available.
  void queryClient.resetQueries({ predicate: ({ queryKey }) => isAbout(queryKey, userId) });
}

/**
 * Blocks someone, then takes them out of everything the app has loaded and
 * loads the rest again. If they can't be found anymore the lists load again
 * too, and it throws like any other failure. Returns false when the person
 * signed out meanwhile: what's in memory is the next account's then.
 */
export async function blockPerson(userId: string): Promise<boolean> {
  const account = requireSignedInUserId();
  const { error, response } = await api.PUT('/api/v1/users/{id}/block', {
    params: { path: { id: userId } },
  });
  if (!response.ok) throw refreshIfGone(toApiError(error, response), account);
  if (account !== signedInUserId()) return false;
  // A list still on its way from before the block would bring them back.
  await queryClient.cancelQueries({ predicate: (query) => showsPeople(query.queryKey) });
  if (account !== signedInUserId()) return false;
  forgetPerson(userId);
  void queryClient.invalidateQueries({
    predicate: ({ queryKey }) => showsPeople(queryKey) && !isAbout(queryKey, userId),
  });
  void queryClient.invalidateQueries({ queryKey: BLOCKED_PEOPLE_KEY });
  return true;
}

/**
 * Unblocks someone, takes them off the list of blocked people and loads the
 * feed and people again, where they may show up now. False as in blockPerson.
 */
export async function unblockPerson(userId: string): Promise<boolean> {
  const account = requireSignedInUserId();
  const { error, response } = await api.DELETE('/api/v1/users/{id}/block', {
    params: { path: { id: userId } },
  });
  if (!response.ok) throw toApiError(error, response);
  if (account !== signedInUserId()) return false;
  await queryClient.cancelQueries({ queryKey: BLOCKED_PEOPLE_KEY });
  if (account !== signedInUserId()) return false;
  queryClient.setQueryData<InfiniteData<BlockPage>>(BLOCKED_PEOPLE_KEY, (blocked) =>
    blocked ? (withoutPerson(blocked, userId) as InfiniteData<BlockPage>) : blocked,
  );
  void queryClient.invalidateQueries({ queryKey: BLOCKED_PEOPLE_KEY });
  reloadPeople();
  return true;
}

/** Reports a post, a comment or a person to the developer. Sending it twice counts once there. */
export async function sendReport(
  target: ModerationTarget,
  reason: ReportReason,
  note: string,
): Promise<void> {
  const account = requireSignedInUserId();
  const { error, response } = await api.POST('/api/v1/reports', {
    body: reportBody(target, reason, note),
  });
  if (!response.ok) throw refreshIfGone(toApiError(error, response), account);
}

/** The same error, after asking for the lists again if what it's about is gone. */
function refreshIfGone(error: Error, account: string): Error {
  if (goneMessage(error) && account === signedInUserId()) reloadPeople();
  return error;
}

/** The people you blocked, newest block first, a page at a time. */
export function useBlockedPeople() {
  return useInfiniteQuery({
    queryKey: BLOCKED_PEOPLE_KEY,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<BlockPage> => {
      const { data, error, response } = await api.GET('/api/v1/me/blocks', {
        params: { query: pageParam ? { cursor: pageParam } : {} },
      });
      if (!data) throw toApiError(error, response);
      return data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}
